import { market } from '@/lib/market';

export const dynamic = 'force-dynamic';

const coins: Record<string, string> = { btc: 'bitcoin', eth: 'ethereum', sol: 'solana' };

export async function GET(request: Request) {
  const url = new URL(request.url);
  const assetId = url.searchParams.get('asset') || 'btc';
  const days = Number(url.searchParams.get('days') || '30');
  if (![7, 30, 90].includes(days) || !market.some((asset) => asset.id === assetId)) {
    return Response.json({ error: 'Geçersiz varlık veya zaman aralığı.' }, { status: 400 });
  }

  // Yerel testte BIST geçmişi için resmî olmayan veri; canlı piyasa fiyatı değildir.
  const allowYahoo = process.env.YAHOO_TEST_FALLBACK === 'true' ||
    (process.env.NODE_ENV === 'development' && process.env.YAHOO_TEST_FALLBACK !== 'false');
  const coin = coins[assetId];
  if (!coin && market.find(a => a.id === assetId)?.category === 'Hisse' && allowYahoo) {
    try {
      const symbol = market.find(a => a.id === assetId)!.symbol;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6500);
      let response: Response;
      try {
        response = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol + '.IS')}?interval=1d&range=${days + 10}d`, {
          headers: { accept: 'application/json', 'User-Agent': 'Mozilla/5.0 (compatible; Portfolia/1.0)' },
          signal: controller.signal, next: { revalidate: 3600 },
        });
      } finally { clearTimeout(timer); }
      if (!response.ok) throw new Error('Veri yok');
      const payload = await response.json();
      const entry = payload?.chart?.result?.[0];
      const stamps: unknown[] = entry?.timestamp || [];
      const prices: unknown[] = entry?.indicators?.quote?.[0]?.close || [];
      const data = stamps.map((stamp, i) => ({
        date: typeof stamp === 'number' ? new Date(stamp * 1000).toISOString().slice(0, 10) : '',
        value: typeof prices[i] === 'number' ? prices[i] : 0,
      })).filter(p => p.date && Number.isFinite(p.value) && p.value > 0).slice(-days);
      if (data.length < 3) throw new Error('Yetersiz veri');
      return Response.json({ asset: assetId, days, mode: 'live', data,
        disclaimer: 'Geçmiş veri kaynağı Yahoo Finance (resmî olmayan, gecikmeli). Ticari kullanımda lisanslı kaynak gerekir.' });
    } catch { /* Kaynak yoksa yanlış grafik üretilmez. */ }
  }
  if (!coin) return Response.json({ asset: assetId, days, mode: 'unavailable', data: [], disclaimer: 'Bu varlık için doğrulanmış geçmiş fiyat verisi bağlı değil.' });

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4200);
    let response: Response;
    try {
      response = await fetch(`https://api.coingecko.com/api/v3/coins/${coin}/market_chart?vs_currency=try&days=${days}&interval=daily`, {
        headers: {
          accept: 'application/json',
          ...(process.env.COINGECKO_DEMO_API_KEY ? { 'x-cg-demo-api-key': process.env.COINGECKO_DEMO_API_KEY } : {}),
        },
        signal: controller.signal,
        next: { revalidate: 180 },
      });
    } finally { clearTimeout(timer); }
    if (!response.ok) throw new Error('Upstream API error');
    const payload: unknown = await response.json();
    if (!payload || typeof payload !== 'object' || !('prices' in payload) || !Array.isArray(payload.prices)) throw new Error('Invalid data');
    const dayMap = new Map<string, number>();
    for (const row of payload.prices as unknown[]) {
      if (!Array.isArray(row) || row.length < 2 || typeof row[0] !== 'number' || typeof row[1] !== 'number' || !Number.isFinite(row[1]) || row[1] <= 0) continue;
      dayMap.set(new Date(row[0]).toISOString().slice(0, 10), row[1]);
    }
    const data = [...dayMap.entries()].map(([date, value]) => ({ date, value })).sort((a, b) => a.date.localeCompare(b.date));
    if (data.length < 3) throw new Error('Not enough points');
    return Response.json({ asset: assetId, days, mode: 'live', data, disclaimer: 'Geçmiş fiyat kaynağı: CoinGecko. Gösterilen veriler gecikmeli olabilir.' });
  } catch {
    return Response.json({ asset: assetId, days, mode: 'unavailable', data: [], disclaimer: 'Geçmiş fiyat kaynağına erişilemiyor. Uydurma grafik gösterilmiyor.' });
  }
}
