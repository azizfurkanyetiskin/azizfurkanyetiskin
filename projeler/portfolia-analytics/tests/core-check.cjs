const fs = require('fs');
const path = require('path');
const Module = require('module');
const assert = require('node:assert/strict');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  if (request.startsWith('@/')) request = path.join(root, request.slice(2)) + '.ts';
  return originalResolve.call(this, request, parent, ...rest);
};
require.extensions['.ts'] = function (mod, filename) {
  const content = fs.readFileSync(filename, 'utf8');
  const { outputText } = ts.transpileModule(content, { fileName: filename, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true } });
  mod._compile(outputText, filename);
};
const { market, initialHoldings } = require(path.join(root, 'lib/market.ts'));
const { analyzePortfolio, validateHoldings } = require(path.join(root, 'lib/analytics.ts'));
const { buildInsights, getRiskSummary, answerWithoutAI } = require(path.join(root, 'lib/insights.ts'));
const { getMarketData } = require(path.join(root, 'lib/live.ts'));
const { GET: historyGET } = require(path.join(root, 'app/api/history/route.ts'));
const { POST: analyzePOST } = require(path.join(root, 'app/api/analyze/route.ts'));
const { POST: insightsPOST } = require(path.join(root, 'app/api/insights/route.ts'));
let count = 0;
function ok(expression, message) { assert.ok(expression, message); count++; }
(async () => {
  ok(market.length === 104 && market.every(a => a.price === 0 && a.history.length === 0), 'Catalog has no fabricated prices');
  ok(validateHoldings(initialHoldings) && initialHoldings.length === 5, 'Sample cost bases valid');
  ok(!validateHoldings([{ id: 'a', assetId: 'btc', quantity: -1, buyPrice: 100 }]), 'Reject negative quantity');
  ok(!validateHoldings([{ id: 'a', assetId: 'btc', quantity: 1, buyPrice: 100 }, { id: 'a', assetId: 'eth', quantity: 1, buyPrice: 100 }]), 'Reject duplicate IDs');
  ok(!validateHoldings(new Array(101).fill({ id:'a', assetId:'btc', quantity:1, buyPrice:100 })), 'Reject huge array');
  const unknown = analyzePortfolio(initialHoldings, market);
  ok(unknown.activeAssets === 5 && unknown.pricedPositions === 0, 'All positions preserved when no price');
  ok(unknown.totalValue === 0 && unknown.totalCost === 0 && unknown.totalCostAll > 0, 'Unknown quotes excluded, cost retained');
  ok(unknown.history.length === 0, 'No synthetic history');
  ok(unknown.isPartial && unknown.missingPrices.length === 5, 'Incomplete portfolio flagged');
  ok(unknown.holdings.every(h => !h.hasPrice && h.profit === 0), 'Missing quote is not booked as loss');
  ok(buildInsights(unknown).length === 1 && buildInsights(unknown)[0].tone === 'warning', 'No fake insights without prices');
  ok(answerWithoutAI(unknown, 'risklerim neler').includes('fiyat'), 'Assistant refuses fake numbers');
  const manual = market.map(asset => ({...asset}));
  manual.find(a => a.id === 'btc').price = 3_000_000;
  manual.find(a => a.id === 'btc').change24h = 2.5;
  manual.find(a => a.id === 'asels').price = 210;
  const partial = analyzePortfolio(initialHoldings, manual);
  ok(partial.pricedPositions === 2 && partial.missingPrices.length === 3, 'Only priced positions counted');
  ok(partial.totalValue > 0 && partial.totalValue === partial.holdings.reduce((sum,row)=>sum+row.currentValue,0), 'Total sums correctly');
  ok(Math.abs(partial.totalCost - partial.holdings.filter(h => h.hasPrice).reduce((sum,h) => sum+h.cost,0)) < .001, 'Cost basis for priced assets');
  ok(Math.abs(partial.totalProfit - (partial.totalValue - partial.totalCost)) < .001, 'Profit arithmetic');
  ok(Math.abs(partial.allocation.reduce((sum,a)=>sum+a.percent,0)-100) < .001, 'Allocation sums to 100');
  const risk = getRiskSummary(partial);
  ok(risk.diversificationScore >= 0 && risk.diversificationScore <= 100, 'Risk score bounded');
  ok(buildInsights(partial).some(i => i.id === 'incomplete'), 'Missing quote prominent warning');
  ok(answerWithoutAI(partial, 'risk').includes('Uyarı:'), 'Rule engine mentions partial portfolio');
  const empty = analyzePortfolio([], market);
  ok(empty.totalCost === 0 && empty.totalValue === 0 && empty.activeAssets === 0 && !empty.isPartial, 'Empty holdings');

  process.env.TWELVEDATA_API_KEY = 'test-only';
  const now = new Date();
  const stamp = now.toISOString();
  const yesterday = new Date(Date.now() - 24*60*60*1000).toISOString().slice(0,10);
  let vendorRequests = 0;
  global.fetch = async input => {
    const u = String(input); vendorRequests++;
    if (u.includes('/coins/markets')) return Response.json([
      { id:'bitcoin', current_price: 3250000, price_change_percentage_24h: 1.5, last_updated:stamp },
      { id:'ethereum', current_price: 120000, price_change_percentage_24h: -1.1, last_updated:stamp },
      { id:'solana', current_price: 9400, price_change_percentage_24h: 4.0, last_updated:stamp },
    ]);
    if (u.includes('/eod?')) return Response.json({ close:'220.5', datetime:yesterday });
    if (u.includes('/quote?')) return Response.json({ close:u.includes('XAU') ? '3000' : '45', previous_close:u.includes('XAU') ? '2980' : '44', timestamp: Math.floor(Date.now()/1000) });
    if (u.includes('/market_chart?')) return Response.json({ prices:Array.from({length:30},(_,i)=>[Date.now()-(29-i)*86400000, 2000+i*12]) });
    throw new Error('Unexpected provider URL: ' + u);
  };
  const [prices, pricesAgain] = await Promise.all([getMarketData(),getMarketData()]);
  ok(prices.mode === 'mixed' && pricesAgain.data.length === 104, 'All prices validated with providers');
  ok(prices.liveSymbols.includes('BTC') && prices.liveSymbols.includes('SOL'), 'CoinGecko source freshness');
  ok(prices.quotes.THYAO.source.includes('BIST kapanış') && prices.quotes.THYAO.status === 'delayed', 'BIST EOD correctly labeled');
  ok(prices.quotes.XAU.status === 'delayed', 'Gold indicator marked delayed');
  ok(prices.data.find(a=>a.symbol==='THYAO').changeKnown === false, 'EOD quote without change field does not invent 0% change');
  ok(prices.data.find(a=>a.symbol==='BTC').changeKnown === true, 'Reported crypto daily change explicitly available');
  ok(prices.data.find(a=>a.symbol==='XAU').price > 0, 'Spot gold formula');
  ok(prices.data.every(a=>a.history.length === 0), 'No fake histories even with live prices');
  ok(vendorRequests === 9, 'Concurrent requests share one cache');
  const fresh = await getMarketData();
  ok(fresh.updatedAt === prices.updatedAt && vendorRequests === 9, 'Recent cache avoids overusing provider credits');
  const invalid = await analyzePOST(new Request('http://localhost/api/analyze',{method:'POST',body:JSON.stringify({holdings:[{id:'x',assetId:'btc',quantity:-1,buyPrice:42}]})}));
  ok(invalid.status === 400, 'API rejects invalid portfolio');
  const good = await analyzePOST(new Request('http://localhost/api/analyze',{method:'POST',body:JSON.stringify({holdings:initialHoldings})}));
  const goodPayload = await good.json();
  ok(good.status === 200 && goodPayload.data.activeAssets === 5 && goodPayload.data.pricedPositions === 5, 'API returns complete valuation');
  ok(goodPayload.data.changeCoverage > 0 && goodPayload.data.changeCoverage < goodPayload.data.pricedPositions, 'Partial daily price change coverage shown');
  const history = await (await historyGET(new Request('http://localhost/api/history?asset=btc&days=30'))).json();
  ok(history.mode === 'live' && history.data.length >= 3, 'Crypto history is provider-backed');
  const unavailableHistory = await (await historyGET(new Request('http://localhost/api/history?asset=thyao&days=30'))).json();
  ok(unavailableHistory.mode === 'unavailable' && unavailableHistory.data.length === 0, 'Non-connected history does not invent data');
  ok((await historyGET(new Request('http://localhost/api/history?asset=unknown&days=500'))).status === 400, 'Reject invalid history query');
  const insight = await (await insightsPOST(new Request('http://localhost/api/insights',{method:'POST',body:JSON.stringify({holdings:initialHoldings,question:'En büyük riskim ne?',preferAI:true})}))).json();
  ok(insight.mode === 'rules' && insight.answer.length > 10, 'Rule engine explicitly identified without AI credentials');
  ok(vendorRequests <= 11, 'Insights reuse shared price cache');
  process.env.OPENAI_API_KEY = 'fake-model-test-key';
  process.env.AI_DEMO_TOKEN = 'fake-demo-token';
  let modelRequestChecked = false;
  const originalFetch = global.fetch;
  global.fetch = async (input, init) => {
    if (String(input).includes('api.openai.com/v1/responses')) {
      const body = JSON.parse(init.body);
      const inputData = JSON.parse(body.input);
      modelRequestChecked = body.store === false && inputData.portfolio.missingPrices.length === 0 &&
        inputData.portfolio.holdings.every(h=>typeof h.hasPrice === 'boolean') &&
        inputData.recentConversation.some(turn => turn.content === 'Önceki sorum');
      return Response.json({ output:[{ content:[{type:'output_text',text:'Model sınama yanıtı.'}]}] });
    }
    return originalFetch(input, init);
  };
  const modelResponse = await (await insightsPOST(new Request('http://localhost/api/insights', {
    method:'POST', headers:{'x-demo-access':'fake-demo-token'},
    body:JSON.stringify({holdings:initialHoldings,question:'Özetle',preferAI:true,
      history:[{role:'user',content:'Önceki sorum'}]})
  }))).json();
  ok(modelResponse.mode === 'ai' && modelResponse.answer === 'Model sınama yanıtı.', 'Authorized model path and parsing');
  ok(modelRequestChecked, 'Model receives guarded structured context, no data gaps fabricated');
  global.fetch = async () => { throw new Error('Provider offline'); };
  const historyUnavailable = await (await historyGET(new Request('http://localhost/api/history?asset=btc&days=7'))).json();
  ok(historyUnavailable.mode === 'unavailable' && historyUnavailable.data.length === 0, 'Offline provider never supplies fabricated chart');
  delete process.env.OPENAI_API_KEY; delete process.env.AI_DEMO_TOKEN;
  console.log(`PASS — ${count} otomatik kontrol (fiyat kaynakları, eksik veri, hesaplama, önbellek, geçmiş veri, API ve analiz asistanı)`);
})().catch(e => { console.error(e); process.exitCode = 1; });
