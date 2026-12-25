import { getMarketData } from '@/lib/live';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const raw = new URL(request.url).searchParams.get('symbols') || '';
  const symbols = raw.slice(0, 400).split(',').filter(s => /^[A-Z0-9]{3,6}$/i.test(s)).slice(0, 20);
  const payload = await getMarketData(symbols);
  return Response.json(payload, { headers: { 'Cache-Control': 'no-store' } });
}
