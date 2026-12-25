import { BIST100_SYMBOLS, market } from './market';
import type { MarketAsset } from './types';

export type QuoteMode = 'live' | 'mixed' | 'unavailable';
export type QuoteStatus = 'current' | 'delayed' | 'stale' | 'unavailable';
export type QuoteInfo = { status: QuoteStatus; source: string; asOf: string | null };
export interface MarketResponse {
  data: MarketAsset[];
  mode: QuoteMode;
  currency: 'TRY';
  updatedAt: string;
  liveSymbols: string[];
  quotes: Record<string, QuoteInfo>;
  missingSymbols: string[];
  disclaimer: string;
}

type DataObject = Record<string, unknown>;
const positive = (n: unknown): number | null => {
  const value = typeof n === 'string' ? Number(n) : n;
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
};
const finite = (n: unknown): number | null => {
  const value = typeof n === 'string' ? Number(n) : n;
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
};
const isRecord = (o: unknown): o is DataObject => !!o && typeof o === 'object' && !Array.isArray(o);
const secAge = (date: string | null) => date ? (Date.now() - new Date(date).getTime()) / 1000 : Number.POSITIVE_INFINITY;

/** Source timestamp must be provider timestamp, not our HTTP request time. */
function twelveDate(o: DataObject): string | null {
  if (typeof o.timestamp === 'number' && o.timestamp > 0) return new Date(o.timestamp * 1000).toISOString();
  if (typeof o.datetime === 'string') {
    const raw = o.datetime.trim();
    const dateString = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw + 'T18:00:00+03:00' : raw.replace(' ', 'T') + '+03:00';
    const d = new Date(dateString);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  return null;
}

async function fetchJson(url: string, headers: Record<string,string>, ttlSeconds: number): Promise<unknown> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);
  try {
    const response = await fetch(url, { headers, next: { revalidate: ttlSeconds }, signal: controller.signal });
    if (!response.ok) throw new Error('Upstream HTTP ' + response.status);
    return await response.json();
  } finally { clearTimeout(timeout); }
}

const coinIds = new Map([['bitcoin', 'btc'], ['ethereum', 'eth'], ['solana', 'sol']]);
const defaultBist: string[] = ['THYAO', 'ASELS', 'TUPRS', 'BIMAS', 'EREGL', 'KCHOL'];
const bistSet = new Set<string>(BIST100_SYMBOLS);
/** Limited quote cache preserves a recently retrieved price when another stock is selected. */
const recentQuotes = new Map<string, { price: number; change: number | null; status: QuoteStatus; source: string; asOf: string | null; until: number }>();
/** Limits unlicensed/test data requests: quote only held or actively selected BIST shares. */
function requestedBist(symbols: string[]): string[] {
  const additions = [...new Set(symbols.map(s => s.toUpperCase().trim()))]
    .filter(s => bistSet.has(s)).slice(0, 20);
  return [...new Set([...defaultBist, ...additions])];
}
/** Avoid flooding unofficial providers with 100 parallel requests. */
async function withConcurrency<T>(items: T[], max: number, task: (item: T) => Promise<void>): Promise<void> {
  let index = 0;
  await Promise.all(Array.from({ length: Math.min(max, items.length) }, async () => {
    while (index < items.length) {
      const item = items[index++];
      try { await task(item); } catch { /* An unavailable quote stays visibly unavailable. */ }
    }
  }));
}

/**
 * Market data never silently substitutes sample numbers for a missing quote.
 * Kripto: CoinGecko (indicative, vendor-cache latency).
 * Hisse: Twelve Data BIST EOD. EOD is NOT real-time exchange price.
 * Gold: indicative XAU/USD × USD/TRY ÷ 31.1034768, NOT a bank physical gram sell price.
 */
async function fetchMarketData(requestedSymbols: string[] = []): Promise<MarketResponse> {
  const bist = requestedBist(requestedSymbols);
  const result = market.map(asset => ({ ...asset, price: 0, change24h: 0, changeKnown: false, history: [] as number[] }));
  const quotes: Record<string, QuoteInfo> = {};
  for (const a of result) quotes[a.symbol] = { status: 'unavailable', source: 'Sağlayıcı bağlantısı yok', asOf: null };

  function apply(symbol: string, value: number, change: number | null, status: QuoteStatus, source: string, asOf: string | null) {
    const asset = result.find(a => a.symbol === symbol);
    if (!asset || !(value > 0) || !Number.isFinite(value)) return;
    // An outdated quote must not enter financial valuation.
    asset.price = status === "stale" ? 0 : value;
    asset.changeKnown = status !== "stale" && change !== null && Number.isFinite(change);
    asset.change24h = asset.changeKnown ? Number(change) : 0;
    // Historic simulations are not inserted as if they were market history.
    asset.history = [];
    quotes[symbol] = { status, source, asOf };
    if (status === 'current' || status === 'delayed') {
      recentQuotes.set(symbol, { price: value, change, status, source, asOf, until: Date.now() + (status === 'current' ? 120_000 : 600_000) });
    }
  }

  // 1. Crypto prices. Public API may rate-limit; optional Demo API key stays on server only.
  const cgKey = process.env.COINGECKO_DEMO_API_KEY?.trim();
  const cryptoTask = (async () => {
    try {
      const payload = await fetchJson(
        'https://api.coingecko.com/api/v3/coins/markets?vs_currency=try&ids=bitcoin%2Cethereum%2Csolana&price_change_percentage=24h',
        { accept: 'application/json', ...(cgKey ? { 'x-cg-demo-api-key': cgKey } : {}) }, 90,
      );
      if (!Array.isArray(payload)) return;
      for (const row of payload) {
        if (!isRecord(row)) continue;
        const symbol = coinIds.get(String(row.id));
        const price = positive(row.current_price);
        if (!symbol || !price) continue;
        const asOf = typeof row.last_updated === 'string' && !Number.isNaN(new Date(row.last_updated).getTime()) ? row.last_updated : null;
        const status: QuoteStatus = asOf && secAge(asOf) < 900 && secAge(asOf) > -300 ? 'current' : 'stale';
        apply(symbol.toUpperCase(), price, finite(row.price_change_percentage_24h), status, 'CoinGecko', asOf);
      }
    } catch { /* Clearly exposed as unavailable; no fabricated fallback. */ }
  })();

  // 2. BIST EOD prices and indicative spot gold. API key and an eligible plan required.
  const twelveKey = process.env.TWELVEDATA_API_KEY?.trim();
  const twelveTask = (async () => {
    if (!twelveKey) return;
    const base = 'https://api.twelvedata.com';
    const headers = { accept: 'application/json', authorization: 'apikey ' + twelveKey };
    const getQuote = async (symbol: string, exchange?: string): Promise<DataObject | null> => {
      const params = new URLSearchParams({ symbol });
      if (exchange) params.set('exchange', exchange);
      try {
        const obj = await fetchJson(`${base}/${exchange ? 'eod' : 'quote'}?${params.toString()}`, headers, exchange ? 3600 : 120);
        return isRecord(obj) && obj.status !== 'error' ? obj : null;
      } catch { return null; }
    };
    await withConcurrency(bist, 5, async symbol => {
      const data = await getQuote(symbol, 'BIST');
      if (!data) return;
      const price = positive(data.close);
      if (!price) return;
      const asOf = twelveDate(data);
      // Twelve Data BIST access currently end-of-day (EOD); never label real-time.
      const status: QuoteStatus = asOf && secAge(asOf) >= 0 && secAge(asOf) <= 7 * 86400 ? 'delayed' : 'stale';
      apply(symbol, price, finite(data.percent_change), status, 'Twelve Data · BIST kapanış', asOf);
    });
    const [gold, fx] = await Promise.all([getQuote('XAU/USD'), getQuote('USD/TRY')]);
    if (gold && fx) {
      const oz = positive(gold.close);
      const usdtry = positive(fx.close);
      if (oz && usdtry) {
        const goldAsOf = twelveDate(gold), fxAsOf = twelveDate(fx);
        const asOf = goldAsOf && fxAsOf ? (new Date(goldAsOf) < new Date(fxAsOf) ? goldAsOf : fxAsOf) : null;
        const status: QuoteStatus = asOf && secAge(asOf) < 3 * 86400 && secAge(asOf) > -300 ? 'delayed' : 'stale';
        const prevGold = positive(gold.previous_close), prevFx = positive(fx.previous_close);
        const prev = prevGold && prevFx ? prevGold * prevFx / 31.1034768 : null;
        const now = oz * usdtry / 31.1034768;
        apply('XAU', now, prev ? (now / prev - 1) * 100 : null, status, 'Twelve Data · spot/gram (gösterge)', asOf);
      }
    }
  })();

  await Promise.all([cryptoTask, twelveTask]);
  // 3. Yerel geliştirme için ücretsiz deneme kaynağı (resmî/lisanslı bir BIST akışı değildir).
  // Üretimde yalnızca YAHOO_TEST_FALLBACK=true açıkça verilirse çalışır.
  // Sağlayıcı erişimi, veri izinleri ve kararlılık garanti edilmez.
  const allowYahoo = process.env.YAHOO_TEST_FALLBACK === 'true' ||
    (process.env.NODE_ENV === 'development' && process.env.YAHOO_TEST_FALLBACK !== 'false');
  if (allowYahoo) {
    const fetchYahoo = async (symbol: string): Promise<{ price: number; change: number | null; time: string } | null> => {
      try {
        const u = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=10d`;
        const data = await fetchJson(u, {
          accept: 'application/json',
          'User-Agent': 'Mozilla/5.0 (compatible; Portfolia/1.0; local-development)',
        }, 300);
        if (!isRecord(data) || !isRecord(data.chart) || !Array.isArray(data.chart.result)) return null;
        const entry = data.chart.result[0];
        if (!isRecord(entry) || !isRecord(entry.meta)) return null;
        const meta = entry.meta;
        const candles = isRecord(entry.indicators) && Array.isArray(entry.indicators.quote) && isRecord(entry.indicators.quote[0])
          ? entry.indicators.quote[0].close : [];
        const stamps = Array.isArray(entry.timestamp) ? entry.timestamp : [];
        const rows = Array.isArray(candles) ? candles.map((value, index) => ({ price: positive(value), ts: positive(stamps[index]) }))
          .filter((row): row is { price: number; ts: number } => row.price !== null && row.ts !== null) : [];
        const latest = rows[rows.length - 1];
        const livePrice = positive(meta.regularMarketPrice);
        const marketStamp = positive(meta.regularMarketTime);
        const useMarket = livePrice && marketStamp && (!latest || marketStamp >= latest.ts);
        const price = useMarket ? livePrice : latest?.price;
        const stamp = useMarket ? marketStamp : latest?.ts;
        if (!price || !stamp || !Number.isFinite(stamp)) return null;
        if (secAge(new Date(stamp * 1000).toISOString()) > 7 * 86400 || secAge(new Date(stamp * 1000).toISOString()) < -300) return null;
        const previous = positive(meta.chartPreviousClose) ?? positive(meta.previousClose) ??
          (rows.length > 1 ? rows[rows.length - 2].price : null);
        return { price, change: previous ? ((price / previous) - 1) * 100 : null, time: new Date(stamp * 1000).toISOString() };
      } catch { return null; }
    };
    // Lisanslı kaynak önceliklidir. Yahoo yalnızca doldurulamayan fiyatlar için denenir.
    const noBist = bist.filter(symbol => quotes[symbol].status === 'unavailable' || quotes[symbol].status === 'stale');
    await Promise.all([
      withConcurrency(noBist, 6, async symbol => {
        const quote = await fetchYahoo(`${symbol}.IS`);
        if (quote) apply(symbol, quote.price, quote.change, 'delayed', 'Yahoo Finance · resmî olmayan / gecikmeli', quote.time);
      }),
      (async () => {
        if (quotes.XAU.status !== 'unavailable' && quotes.XAU.status !== 'stale') return;
        const [gold, fx] = await Promise.all([fetchYahoo('XAUUSD=X'), fetchYahoo('USDTRY=X')]);
        if (!gold || !fx) return;
        const date = gold.time < fx.time ? gold.time : fx.time;
        apply('XAU', gold.price * fx.price / 31.1034768, null, 'delayed',
          'Yahoo Finance · resmî olmayan gram/spot gösterge', date);
      })(),
    ]);
  }

  // Retain only clearly timestamped recent quotes for stocks the user previously inspected.
  // Never turn an expired or stale quote into a fresh price.
  for (const asset of result) {
    if (quotes[asset.symbol].status !== 'unavailable') continue;
    const previous = recentQuotes.get(asset.symbol);
    if (!previous) continue;
    if (previous.until <= Date.now() || !previous.asOf || secAge(previous.asOf) > 7 * 86400) {
      recentQuotes.delete(asset.symbol);
      continue;
    }
    apply(asset.symbol, previous.price, previous.change, previous.status, previous.source, previous.asOf);
  }

  const liveSymbols = result.filter(a => quotes[a.symbol].status === 'current').map(a => a.symbol);
  const missingSymbols = result.filter(a => quotes[a.symbol].status === 'unavailable' || quotes[a.symbol].status === 'stale').map(a => a.symbol);
  const knownCount = result.filter(a => quotes[a.symbol].status === 'current' || quotes[a.symbol].status === 'delayed').length;
  const mode: QuoteMode = knownCount === 0 ? 'unavailable' : knownCount === result.length ? 'live' : 'mixed';
  return {
    data: result, mode, currency: 'TRY', updatedAt: new Date().toISOString(), liveSymbols, quotes, missingSymbols,
    disclaimer: `${knownCount}/${result.length} varlığın fiyatı sağlayıcıdan alındı. ` +
      'BIST verileri kapanış veya gecikmeli kaynaktır; gerçek zamanlı olduğu iddia edilmez. Gram altın spot göstergesidir. ' +
      'BIST 100 listesi dönemsel olarak güncellenir; fiyatlar önce portföydeki/seçilen hisseler için sorgulanır. ' +
      'Eksik veya eski fiyatlar değerlemeye katılmaz; toplam portföy değeri kısmi olabilir. Kaynak zamanları piyasa ve ayarlar ekranında görüntülenebilir.',
  };
}

const caches = new Map<string, { until: number; value: MarketResponse }>();
const pending = new Map<string, Promise<MarketResponse>>();
/** Each focused symbol selection has a short cache. Never fabricate the rest of the prices. */
export async function getMarketData(requestedSymbols: string[] = []): Promise<MarketResponse> {
  const normalized = requestedBist(requestedSymbols);
  const key = normalized.slice().sort().join(',');
  const cached = caches.get(key);
  if (cached && cached.until > Date.now()) return cached.value;
  const running = pending.get(key);
  if (running) return running;
  const task = fetchMarketData(normalized).then(value => {
    caches.set(key, { value, until: Date.now() + 60_000 });
    if (caches.size > 32) caches.delete(caches.keys().next().value!);
    return value;
  }).finally(() => { pending.delete(key); });
  pending.set(key, task);
  return task;
}
