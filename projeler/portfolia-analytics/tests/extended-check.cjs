const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const oldResolve = Module._resolveFilename;
Module._resolveFilename = function(req, parent, ...rest){
  if(req.startsWith('@/')) req=path.join(root,req.slice(2))+'.ts';
  return oldResolve.call(this,req,parent,...rest);
};
require.extensions['.ts'] = function(mod, file){
  const src=fs.readFileSync(file,'utf8');
  const output=ts.transpileModule(src,{fileName:file,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}});
  mod._compile(output.outputText,file);
};
function testSyntax(dir){
  let count=0;
  for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
    const p=path.join(dir,entry.name);
    if(entry.isDirectory()) count+=testSyntax(p);
    else if(/\.(ts|tsx)$/.test(p)&&!p.endsWith('.d.ts')){
      const output=ts.transpileModule(fs.readFileSync(p,'utf8'),{
        fileName:p,reportDiagnostics:true,
        compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX},
      });
      const error=(output.diagnostics||[]).filter(d=>d.category===ts.DiagnosticCategory.Error);
      assert.equal(error.length,0,`${p} syntax`);count++;
    }
  }
  return count;
}
(async()=>{
 const files=testSyntax(path.join(root,'components'))+testSyntax(path.join(root,'app'))+testSyntax(path.join(root,'lib'));
 assert.ok(files>=15);
 process.env.NODE_ENV='development';
 process.env.YAHOO_TEST_FALLBACK='true';
 delete process.env.TWELVEDATA_API_KEY;
 delete process.env.OPENAI_API_KEY;
 const date=new Date().toISOString();
 const stamp=Math.floor(Date.now()/1000);
 let requests=0;
 global.fetch=async (url,options)=>{
  requests++;
  url=String(url);
  if(url.includes('/coins/markets')) return Response.json([{id:'bitcoin',current_price:4200000,last_updated:date,price_change_percentage_24h:2},{id:'ethereum',current_price:130000,last_updated:date,price_change_percentage_24h:1},{id:'solana',current_price:9000,last_updated:date,price_change_percentage_24h:-2}]);
  if(url.includes('finance/chart')){
    if(url.includes('XAUUSD')||url.includes('USDTRY')) return Response.json({chart:{result:[{meta:{regularMarketPrice:url.includes('XAUUSD')?3000:42,regularMarketTime:stamp},timestamp:[stamp-86400,stamp],indicators:{quote:[{close:[200,250]}]}}]}});
    return Response.json({chart:{result:[{meta:{regularMarketPrice:500,regularMarketTime:stamp,chartPreviousClose:480},timestamp:[stamp-86400,stamp],indicators:{quote:[{close:[480,500]}]}}]}});
  }
  throw Error('Unexpected '+url);
 };
 const {getMarketData}=require(path.join(root,'lib/live.ts'));
 const result=await getMarketData();
 assert.equal(result.data.length,104);
 assert.equal(result.data.filter(a=>a.category==='Hisse').length,100);
 assert.equal(new Set(result.data.map(a=>a.symbol)).size,104);
 assert.equal(result.quotes.THYAO.status,'delayed');
 assert.match(result.quotes.THYAO.source,/resmî olmayan/);
 assert.equal(result.data.find(a=>a.id==='thyao').price,500);
 assert.equal(result.data.find(a=>a.id==='btc').price,4200000);
 assert.ok(result.data.find(a=>a.id==='xau').price>0);
 assert.ok(requests>=8);
 const {getMarketData: getMore}=require(path.join(root,'lib/live.ts'));
 const focused=await getMore(['GARAN','SISE']);
 assert.equal(focused.quotes.GARAN.status,'delayed');
 assert.equal(focused.quotes.SISE.status,'delayed');
 assert.ok(focused.data.find(a=>a.symbol==='GARAN').price>0);
 const {GET:history}=require(path.join(root,'app/api/history/route.ts'));
 const historyResponse=await (await history(new Request('http://localhost/api/history?asset=thyao&days=7'))).json();
 // 2 values are insufficient, so no synthetic chart is presented.
 assert.equal(historyResponse.mode,'unavailable');
 const {POST:insights}=require(path.join(root,'app/api/insights/route.ts'));
 process.env.OLLAMA_ENABLED='true';process.env.OLLAMA_MODEL='qwen2.5:7b';
 const {initialHoldings}=require(path.join(root,'lib/market.ts'));
 const originalFetch=global.fetch;
 global.fetch=async (url,options)=>{
  if(String(url).includes('/api/chat')) return Response.json({message:{content:'Portföy riskleri sayısal olarak değerlendirildi.'}});
  return originalFetch(url,options);
 };
 const res=await (await insights(new Request('http://localhost/api/insights',{method:'POST',body:JSON.stringify({holdings:initialHoldings,question:'En büyük risk nedir?',preferAI:true})}))).json();
 assert.equal(res.mode,'ai');
 assert.equal(res.provider,'Yerel model');
 assert.match(res.answer,/riskleri/);
 console.log(`PASS — ${files} TS/TSX sözdizimi, BIST/altın test kaynağı, geçmiş veri filtresi, yerel yapay zekâ akışı`);
})().catch(e=>{console.error(e);process.exitCode=1});
