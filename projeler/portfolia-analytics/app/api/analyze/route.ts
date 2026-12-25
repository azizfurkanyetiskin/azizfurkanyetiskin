import { analyzePortfolio, validateHoldings } from '@/lib/analytics';
import { getMarketData } from '@/lib/live';
import { market } from '@/lib/market';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const length = Number(request.headers.get('content-length') || 0);
    if (length > 50_000) return Response.json({ error: 'İstek çok büyük.' }, { status: 413 });
    const body: unknown = await request.json();
    if (!body || typeof body !== 'object' || !('holdings' in body) || !validateHoldings(body.holdings)) {
      return Response.json({ error: 'Geçersiz portföy verisi.' }, { status: 400 });
    }
    const quotes = await getMarketData(body.holdings.map(h => market.find(a => a.id === h.assetId)?.symbol || ''));
    if (body.holdings.some((holding) => !quotes.data.some((asset) => asset.id === holding.assetId))) {
      return Response.json({ error: 'Tanımsız varlık seçildi.' }, { status: 400 });
    }
    return Response.json({ data: analyzePortfolio(body.holdings, quotes.data), mode: quotes.mode, liveSymbols: quotes.liveSymbols }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return Response.json({ error: 'JSON isteği okunamadı.' }, { status: 400 });
  }
}
