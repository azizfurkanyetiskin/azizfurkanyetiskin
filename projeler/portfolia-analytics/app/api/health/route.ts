export const dynamic = 'force-dynamic';
export async function GET() {
  const hasOpenAI = Boolean(process.env.OPENAI_API_KEY?.trim());
  const ollamaConfigured = process.env.OLLAMA_ENABLED === 'true';
  const protectedAccessReady = process.env.NODE_ENV === 'development' || Boolean(process.env.AI_DEMO_TOKEN);
  let ollamaReady = false;
  if (ollamaConfigured) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1800);
    try {
      const response = await fetch('http://127.0.0.1:11434/api/tags', { signal: controller.signal, cache: 'no-store' });
      if (response.ok) {
        const json: unknown = await response.json();
        const model = process.env.OLLAMA_MODEL || 'qwen2.5:7b';
        ollamaReady = !!json && typeof json === 'object' && 'models' in json &&
          Array.isArray(json.models) && json.models.some((m: unknown) => !!m && typeof m === 'object' && 'name' in m && String(m.name) === model);
      }
    } catch { /* Local model offline. */ } finally { clearTimeout(timer); }
  }
  return Response.json({
    service: 'portfolia', status: 'ok', version: '5.0.0',
    aiConfigured: (hasOpenAI || ollamaReady) && protectedAccessReady,
    aiProvider: !protectedAccessReady ? 'Erişim kodu yapılandırılmadı' : hasOpenAI ? 'OpenAI' : ollamaReady ? 'Yerel model' : 'Kurallı analiz',
    modelAccessRequired: process.env.NODE_ENV !== 'development' && (hasOpenAI || ollamaConfigured),
    providers: { crypto: 'CoinGecko', stocks: process.env.TWELVEDATA_API_KEY ? 'Twelve Data' :
      (process.env.NODE_ENV === 'development' && process.env.YAHOO_TEST_FALLBACK !== 'false' ? 'Deneme kaynağı (Yahoo)' : 'Yapılandırılmadı'),
      gold: process.env.TWELVEDATA_API_KEY ? 'Twelve Data' : 'Deneme kaynağı / yapılandırılmadı' },
    time: new Date().toISOString(),
  }, { headers: { 'Cache-Control': 'no-store' } });
}
