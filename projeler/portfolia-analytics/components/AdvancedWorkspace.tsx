'use client';

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type Dispatch, type SetStateAction } from 'react';
import type { AnalysisResult, Holding, MarketAsset, HistoryPoint } from '@/lib/types';
import { validateHoldings } from '@/lib/analytics';
import { buildInsights, getRiskSummary } from '@/lib/insights';
import { initialHoldings } from '@/lib/market';
import type { QuoteInfo, QuoteMode } from '@/lib/live';

type View = 'market' | 'analytics' | 'assistant' | 'settings';
type SortKey = 'symbol' | 'price' | 'change24h';
type QuoteState = { mode: QuoteMode; liveSymbols: string[]; quotes: Record<string, QuoteInfo>; missingSymbols: string[]; updatedAt: string; disclaimer: string };

type Props = {
  view: View;
  assets: MarketAsset[];
  analysis: AnalysisResult | null;
  holdings: Holding[];
  setHoldings: Dispatch<SetStateAction<Holding[]>>;
  quoteState: QuoteState;
  refresh: (symbol?: string) => Promise<void>;
  toast: (message: string) => void;
};

const formatMoney = (value: number) => new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', maximumFractionDigits: 2 }).format(value);
const fmt = (value: number, digits = 2) => new Intl.NumberFormat('tr-TR', { maximumFractionDigits: digits }).format(value);
const percent = (value: number) => `${value >= 0 ? '+' : ''}${fmt(value)}%`;
function getStored<T>(key: string, fallback: T): T { try { const item = localStorage.getItem(key); return item ? JSON.parse(item) as T : fallback; } catch { return fallback; } }
function download(name: string, content: string, mime: string) {
  const url = URL.createObjectURL(new Blob(['\ufeff', content], { type: mime }));
  const link = document.createElement('a'); link.href = url; link.download = name; document.body.appendChild(link); link.click(); link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function MiniLine({ points, color = '#7aa8ff' }: { points: HistoryPoint[]; color?: string }) {
  if (points.length < 2) return <div className="advanced-empty">Grafik için yeterli veri bulunmuyor.</div>;
  const values = points.map((p) => p.value);
  const low = Math.min(...values), high = Math.max(...values);
  const scale = Math.max(high - low, 0.01);
  const path = points.map((p, i) => `${i ? 'L' : 'M'} ${((i / (points.length - 1)) * 680).toFixed(2)} ${(170 - ((p.value - low) / scale) * 145).toFixed(2)}`).join(' ');
  return <div className="advanced-line-wrap"><svg viewBox="0 0 680 190" preserveAspectRatio="none" role="img" aria-label="Fiyat değişimi grafiği"><defs><linearGradient id="adv-chart-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity=".28"/><stop offset="100%" stopColor={color} stopOpacity="0"/></linearGradient></defs><line x1="0" x2="680" y1="170" y2="170" stroke="#36445b" strokeDasharray="5 6"/><line x1="0" x2="680" y1="95" y2="95" stroke="#36445b" strokeDasharray="5 6"/><path d={`${path} L 680 190 L 0 190 Z`} fill="url(#adv-chart-fill)"/><path d={path} stroke={color} strokeWidth="3" fill="none" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/></svg><div className="advanced-chart-labels"><span>{points[0]?.date}</span><span>{formatMoney(low)} – {formatMoney(high)}</span><span>{points[points.length - 1]?.date}</span></div></div>;
}

export default function AdvancedWorkspace({ view, assets, analysis, holdings, setHoldings, quoteState, refresh, toast }: Props) {
  const requestedRef = useRef<Set<string>>(new Set());
  const [watchlist, setWatchlist] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortKey>('change24h');
  const [selectedId, setSelectedId] = useState('btc');
  const [compareId, setCompareId] = useState('eth');
  const [period, setPeriod] = useState<7 | 30 | 90>(30);
  const [history, setHistory] = useState<HistoryPoint[]>([]);
  const [historyMode, setHistoryMode] = useState<'loading' | 'live' | 'unavailable'>('loading');
  const [question, setQuestion] = useState('Portföyümün en büyük riskleri nelerdir?');
  const [conversation, setConversation] = useState<Array<{ role: 'user' | 'assistant'; content: string; mode?: 'ai' | 'rules' }>>([]);
  const [thinking, setThinking] = useState(false);
  const [aiAccess, setAiAccess] = useState('');
  const [aiState, setAiState] = useState<{ aiConfigured: boolean; aiProvider: string; modelAccessRequired: boolean } | null>(null);
  const [storageReady, setStorageReady] = useState(false);
  const [shocks, setShocks] = useState({ stocks: -10, crypto: -25, commodities: 5 });
  const [alerts, setAlerts] = useState<Record<string, number>>({});
  const [alertPrice, setAlertPrice] = useState('');
  const [targetWeight, setTargetWeight] = useState(20);
  const [editId, setEditId] = useState('');
  const [editQty, setEditQty] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const importRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch('/api/health', { cache: 'no-store' })
      .then(r => r.ok ? r.json() : Promise.reject(new Error('health')))
      .then(data => setAiState(data))
      .catch(() => setAiState({ aiConfigured: false, aiProvider: 'Bağlantı kurulamadı', modelAccessRequired: false }));
  }, []);
  useEffect(() => {
    setWatchlist(getStored('portfolia-watchlist-v2', ['btc', 'eth', 'xau']));
    setAlerts(getStored('portfolia-alerts-v2', {}));
    try { setAiAccess(sessionStorage.getItem('portfolia-access-v5') || ''); localStorage.removeItem('portfolia-access-v2'); } catch { /* storage unavailable */ }
    setStorageReady(true);
  }, []);
  useEffect(() => { if (!storageReady) return; try { localStorage.setItem('portfolia-watchlist-v2', JSON.stringify(watchlist)); } catch { /* storage unavailable */ } }, [watchlist, storageReady]);
  useEffect(() => { if (!storageReady) return; try { localStorage.setItem('portfolia-alerts-v2', JSON.stringify(alerts)); } catch { /* storage unavailable */ } }, [alerts, storageReady]);

  useEffect(() => {
    if (view !== 'market') return;
    const controller = new AbortController();
    setHistoryMode('loading');
    fetch(`/api/history?asset=${encodeURIComponent(selectedId)}&days=${period}`, { signal: controller.signal })
      .then(async (result) => { if (!result.ok) throw new Error('Geçmiş fiyat alınamadı'); return result.json() as Promise<{ mode: 'live' | 'unavailable'; data: HistoryPoint[] }> })
      .then((result) => { setHistory(result.data); setHistoryMode(result.mode); })
      .catch((error: unknown) => { if (error instanceof Error && error.name === 'AbortError') return; setHistory([]); setHistoryMode('unavailable'); });
    return () => controller.abort();
  }, [selectedId, period, view]);

  useEffect(() => {
    if (view !== 'market') return;
    const selected = assets.find(a => a.id === selectedId);
    if (!selected || selected.category !== 'Hisse' || selected.price > 0 || requestedRef.current.has(selected.symbol)) return;
    requestedRef.current.add(selected.symbol);
    void refresh(selected.symbol);
  }, [selectedId, view, assets, refresh]);

  const selectedAsset = assets.find((a) => a.id === selectedId);
  const compareAsset = assets.find((a) => a.id === compareId);
  const filtered = useMemo(() => [...assets].filter((a) => `${a.symbol} ${a.name} ${a.category}`.toLocaleLowerCase('tr-TR').includes(query.toLocaleLowerCase('tr-TR'))).sort((a, b) => sort === 'symbol' ? a.symbol.localeCompare(b.symbol) : Number(b.price > 0) - Number(a.price > 0) || b[sort] - a[sort]), [assets, query, sort]);
  const insights = useMemo(() => analysis ? buildInsights(analysis) : [], [analysis]);
  const risk = useMemo(() => analysis ? getRiskSummary(analysis) : null, [analysis]);
  const simulatedValue = useMemo(() => analysis?.holdings.filter(row => row.hasPrice).reduce((sum, row) => {
    const change = row.category === 'Kripto' ? shocks.crypto : row.category === 'Hisse' ? shocks.stocks : shocks.commodities;
    return sum + row.currentValue * (1 + change / 100);
  }, 0) ?? 0, [analysis, shocks]);
  const scenarioDelta = simulatedValue - (analysis?.totalValue ?? 0);
  const watchEntries = watchlist.map((id) => assets.find((a) => a.id === id)).filter((asset): asset is MarketAsset => !!asset);
  const triggeredAlerts = assets.filter((asset) => Number.isFinite(alerts[asset.id]) && alerts[asset.id] > 0 && asset.price > 0 && asset.price >= alerts[asset.id]);
  const trackedRow = analysis?.holdings.find((row) => row.id === editId);

  function toggleWatch(id: string) { setWatchlist((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]); }
  function saveAlert() { const price = Number(alertPrice); if (!Number.isFinite(price) || price <= 0) { toast('Geçerli bir hedef fiyat girin.'); return; } setAlerts((old) => ({ ...old, [selectedId]: price })); toast('Fiyat hedefi kaydedildi. Uygulama açıkken kontrol edilir.'); }
  function exportJson() { download('portfolia-portfoy.json', JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), holdings }, null, 2), 'application/json'); toast('JSON yedeği indirildi.'); }
  function exportCsv() {
    const header = 'id,assetId,quantity,buyPrice';
    const body = holdings.map((h) => [h.id, h.assetId, h.quantity, h.buyPrice].join(','));
    download('portfolia-portfoy.csv', [header, ...body].join('\r\n'), 'text/csv;charset=utf-8'); toast('CSV dosyası indirildi.');
  }
  async function importFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]; if (!file) return;
    try {
      if (file.size > 100_000) throw new Error('Dosya çok büyük (en fazla 100 KB).');
      const text = await file.text();
      let rows: unknown;
      if (file.name.toLowerCase().endsWith('.json')) {
        const parsed: unknown = JSON.parse(text);
        rows = Array.isArray(parsed) ? parsed : parsed && typeof parsed === 'object' && 'holdings' in parsed ? parsed.holdings : null;
      } else if (file.name.toLowerCase().endsWith('.csv')) {
        const [header, ...lines] = text.trim().replace(/^\uFEFF/, '').split(/\r?\n/);
        if (header.trim() !== 'id,assetId,quantity,buyPrice') throw new Error('CSV başlıkları: id,assetId,quantity,buyPrice olmalı.');
        rows = lines.filter(Boolean).map((line) => { const fields = line.split(','); if (fields.length !== 4) throw new Error('CSV satır biçimi hatalı.'); return { id: fields[0], assetId: fields[1], quantity: Number(fields[2]), buyPrice: Number(fields[3]) }; });
      } else throw new Error('Yalnızca JSON veya CSV yüklenebilir.');
      if (!validateHoldings(rows)) throw new Error('Dosyada geçersiz portföy verileri var.');
      if (rows.some((r) => !assets.some((a) => a.id === r.assetId))) throw new Error('Dosyada desteklenmeyen varlık bulunuyor.');
      if (!window.confirm('İçe aktarılan portföy mevcut pozisyonların üzerine yazılacak. Devam edilsin mi?')) return;
      setHoldings(rows); toast(`${rows.length} yatırım pozisyonu içe aktarıldı.`);
    } catch (error) { toast(error instanceof Error ? error.message : 'Dosya içe aktarılamadı.'); }
    finally { if (event.target) event.target.value = ''; }
  }
  async function askAnalyst() {
    const asked = question.trim();
    if (!asked) return;
    setThinking(true);
    const prior = conversation.slice(-6).map(turn => ({ role: turn.role, content: turn.content }));
    setConversation(old => [...old, { role: 'user', content: asked }]);
    setQuestion('');
    try {
      const response = await fetch('/api/insights', {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...(aiAccess ? { 'x-demo-access': aiAccess } : {}) },
        body: JSON.stringify({ holdings, question: asked, preferAI: true, history: prior }),
      });
      const result = await response.json() as { answer?: string; mode?: 'ai' | 'rules'; error?: string; reason?: string };
      if (!response.ok) throw new Error(result.error || 'Analiz isteği başarısız.');
      setConversation(old => [...old, { role: 'assistant' as const, content: (result.answer || 'Yanıt oluşturulamadı.') + (result.mode === 'rules' && result.reason ? `\n\nVeri notu: ${result.reason}` : ''), mode: result.mode || 'rules' }].slice(-16));
    } catch (error) {
      setConversation(old => [...old, { role: 'assistant' as const, content: error instanceof Error ? error.message : 'Bağlantı hatası.', mode: 'rules' as const }].slice(-16));
    } finally { setThinking(false); }
  }
  function startEdit(id: string, qty: number, price: number) { setEditId(id); setEditQty(String(qty)); setEditPrice(String(price)); }
  function saveEdit() {
    const quantity = Number(editQty), buyPrice = Number(editPrice);
    if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(buyPrice) || buyPrice <= 0) { toast('Miktar ve alış fiyatı pozitif olmalı.'); return; }
    setHoldings((old) => old.map((item) => item.id === editId ? { ...item, quantity, buyPrice } : item)); setEditId(''); toast('Pozisyon güncellendi.');
  }
  function saveCode(value: string) { setAiAccess(value); try { sessionStorage.setItem('portfolia-access-v5', value); } catch { /* storage unavailable */ } }

  if (view === 'market') return <div className="advanced-page">
    <div className="advanced-topline"><span>PİYASA GÖZLEMİ</span><span>{quoteState.mode === 'unavailable' ? 'Fiyat bekleniyor' : 'Kaynak doğrulamalı piyasa verileri'}</span></div>
    <div className="advanced-two-col"><section className="panel advanced-main-panel"><div className="panel-heading"><div><h3>BIST 100 ve Piyasa Radarı</h3><p>100 BIST hissesi, kripto ve altın. Bir hisseyi seçince fiyatı sorgulanır.</p></div><button className="button-ghost" onClick={() => void refresh()}>↻ Fiyatları yenile</button></div>
      <div className="advanced-toolbar"><input className="advanced-input" aria-label="Piyasa araması" placeholder="Sembol veya varlık adı ara..." value={query} onChange={(e) => setQuery(e.target.value)}/><select className="advanced-select" aria-label="Sıralama" value={sort} onChange={(e) => setSort(e.target.value as SortKey)}><option value="change24h">24s değişim</option><option value="price">Birim fiyat</option><option value="symbol">Sembol</option></select></div>
      <div className="table-scroll"><table className="holdings-table advanced-table"><thead><tr><th>VARLIK</th><th>FİYAT</th><th>DEĞİŞİM</th><th>KAYNAK</th><th>TAKİP</th></tr></thead><tbody>{filtered.map((a) => <tr key={a.id} className={selectedId === a.id ? 'advanced-highlight' : ''}><td><button className="asset-inline-button" onClick={() => setSelectedId(a.id)}><span className="small-asset-dot" style={{ background: a.color }}/><strong>{a.symbol}</strong><small>{a.name}</small></button></td><td>{a.price > 0 ? formatMoney(a.price) : 'Veri yok'}</td><td className={a.price > 0 ? (a.change24h >= 0 ? 'positive' : 'negative') : ''}>{a.price > 0 && a.changeKnown ? percent(a.change24h) : '—'}</td><td><span title={`${quoteState.quotes[a.symbol]?.source || "Veri kaynağı yok"} · ${quoteState.quotes[a.symbol]?.asOf ? new Date(quoteState.quotes[a.symbol].asOf!).toLocaleString("tr-TR") : "Zaman bilinmiyor"}`} className={`advanced-source ${quoteState.liveSymbols.includes(a.symbol) ? 'live' : ''}`}>{quoteState.quotes[a.symbol]?.status === 'current' ? 'Güncel' : quoteState.quotes[a.symbol]?.status === 'delayed' ? 'Kapanış' : quoteState.quotes[a.symbol]?.status === 'stale' ? 'Eski' : 'Veri yok'}</span></td><td><button className={`advanced-star ${watchlist.includes(a.id) ? 'checked' : ''}`} aria-label={`${a.symbol} takip et`} onClick={() => toggleWatch(a.id)}>{watchlist.includes(a.id) ? '★' : '☆'}</button></td></tr>)}</tbody></table></div>
    </section><div className="advanced-side-stack"><section className="panel advanced-side-panel"><div className="advanced-label">SEÇİLİ VARLIK</div><h3>{selectedAsset?.name || 'Varlık seçin'} <span>{selectedAsset?.symbol}</span></h3><strong className="advanced-feature-number">{selectedAsset?.price ? formatMoney(selectedAsset.price) : 'Veri yok'}</strong><div className="advanced-inline"><span className={selectedAsset && selectedAsset.change24h >= 0 ? 'positive' : 'negative'}>{selectedAsset?.price && selectedAsset.changeKnown ? percent(selectedAsset.change24h) : '—'}</span><span>Son fiyat değişimi</span></div><div className="advanced-period">{([7, 30, 90] as const).map((d) => <button key={d} className={period === d ? 'active' : ''} onClick={() => setPeriod(d)}>{d}G</button>)}</div>{historyMode === 'loading' ? <div className="advanced-empty">Grafik yükleniyor...</div> : <MiniLine points={history} color={selectedAsset?.color}/>}<p className="advanced-disclaimer">{historyMode === 'live' ? (selectedAsset?.category === 'Kripto' ? 'Geçmiş veri kaynağı: CoinGecko. Gecikme olabilir.' : 'Deneme geçmiş verisi: resmî olmayan sağlayıcı; gecikme ve kullanım kısıtlaması olabilir.') : 'Geçmiş fiyat bulunamadı; doğrulanmamış grafik gösterilmiyor.'}</p></section>
    <section className="panel advanced-side-panel"><div className="panel-heading"><h3>Fiyat Alarmı</h3><span className="small-tag">TARAYICI</span></div><p className="advanced-muted">Seçilen varlık hedef fiyata ulaştığında uygulama açıkken işaretlenir.</p><div className="advanced-inline"><input className="advanced-input" type="number" min="0.01" step="any" value={alertPrice} onChange={(e) => setAlertPrice(e.target.value)} placeholder="Hedef fiyat (₺)"/><button className="button-primary" onClick={saveAlert}>Kaydet</button></div>{alerts[selectedId] && <p className="advanced-small">Kayıtlı hedef: {formatMoney(alerts[selectedId])} <button className="advanced-link" onClick={() => setAlerts((old) => { const updated = { ...old }; delete updated[selectedId]; return updated; })}>Sil</button></p>}</section></div></div>
    <div className="advanced-two-col"><section className="panel advanced-side-panel"><h3>Takip Listem <span className="advanced-count">{watchEntries.length}</span></h3><div className="advanced-watch-grid">{watchEntries.length ? watchEntries.map((a) => <button className="advanced-watch" key={a.id} onClick={() => setSelectedId(a.id)}><span>{a.symbol}<small>{a.name}</small></span><strong>{a.price > 0 ? formatMoney(a.price) : 'Veri yok'}</strong></button>) : <p className="advanced-muted">Piyasa listesinden yıldız ile varlık ekleyin.</p>}</div></section><section className="panel advanced-side-panel"><h3>Hedef Kontrolü</h3>{triggeredAlerts.length ? triggeredAlerts.map((a) => <div className="advanced-alert" key={a.id}>● {a.symbol}: {formatMoney(a.price)} ≥ {formatMoney(alerts[a.id])}</div>) : <p className="advanced-muted">Şu anda ulaşılan bir hedef bulunmuyor.</p>}<p className="advanced-disclaimer">Arka plan bildirimi veya borsa emir sistemi içermez.</p></section></div>
    <section className="panel advanced-main-panel"><div className="panel-heading"><div><h3>Varlık Karşılaştırması</h3><p>İki varlığın fiyatını ve son bildirilen değişimini yan yana incele.</p></div></div><div className="advanced-compare-select"><label>Birinci varlık<select className="advanced-select" value={selectedId} onChange={(e) => setSelectedId(e.target.value)}>{assets.map((a) => <option key={a.id} value={a.id}>{a.symbol} — {a.name}</option>)}</select></label><label>İkinci varlık<select className="advanced-select" value={compareId} onChange={(e) => setCompareId(e.target.value)}>{assets.map((a) => <option key={a.id} value={a.id}>{a.symbol} — {a.name}</option>)}</select></label></div><div className="advanced-compare-grid">{[selectedAsset, compareAsset].map((a, index) => a && <div className="advanced-compare-card" key={index}><div className="advanced-compare-title"><span className="small-asset-dot" style={{ background: a.color }}/><strong>{a.symbol}</strong><small>{a.name}</small></div><strong>{a.price > 0 ? formatMoney(a.price) : 'Veri yok'}</strong><div className={a.change24h >= 0 ? 'positive' : 'negative'}>Son değişim: {a.price > 0 && a.changeKnown ? percent(a.change24h) : '—'}</div><span className="advanced-small">{quoteState.quotes[a.symbol]?.source || 'Sağlayıcı bağlantısı yok'}</span></div>)}</div><p className="advanced-disclaimer">Birim fiyatlar farklı ölçeklerdedir; farklı varlıkların mutlak fiyatları doğrudan performans karşılaştırması değildir. Geçmiş getiri verisi sunulmadığında tahmini değer gösterilmez.</p></section>
  </div>;

  if (view === 'analytics') return <div className="advanced-page">
    <div className="advanced-topline"><span>PORTFÖY İÇGÖRÜLERİ</span><span>Analitik motoru v2.0</span></div>
    <div className="advanced-metric-grid"><div className="advanced-metric"><small>DAĞILIM SKORU</small><strong>{analysis?.pricedPositions ? risk?.diversificationScore ?? 0 : "—"}<em>/100</em></strong><p>Yalnızca pozisyon ağırlıklarına dayalıdır.</p></div><div className="advanced-metric"><small>EN BÜYÜK POZİSYON</small><strong>{risk?.largestSymbol ?? '—'}</strong><p>Portföy payı %{fmt(risk?.largestWeight ?? 0, 1)}</p></div><div className="advanced-metric"><small>YOĞUNLAŞMA ENDEKSİ</small><strong>{risk?.concentrationIndex ?? 0}</strong><p>HHI (0–10.000 aralığı)</p></div><div className="advanced-metric"><small>TOPLAM GETİRİ</small><strong className={(analysis?.totalProfit ?? 0) >= 0 ? 'positive' : 'negative'}>{percent(analysis?.totalProfitPercent ?? 0)}</strong><p>{analysis?.isPartial ? 'Kısmi değerleme · fiyat eksik' : 'Alış maliyetine göre, gerçekleşmemiş'}</p></div></div>
    <div className="advanced-two-col"><section className="panel advanced-main-panel"><div className="panel-heading"><div><h3>Akıllı İçgörüler</h3><p>Mevcut portföy verilerinden hesaplanan göstergeler.</p></div><span className="small-tag">KURAL BAZLI</span></div><div className="insight-grid">{insights.map((i) => <article key={i.id} className={`insight-card ${i.tone}`}><div className="insight-marker">{i.tone === 'warning' ? '!' : i.tone === 'positive' ? '✓' : '↗'}</div><div><h4>{i.title}</h4><p>{i.body}</p></div></article>)}</div></section>
    <section className="panel advanced-side-panel"><h3>Stres Testi</h3><p className="advanced-muted">Her varlık sınıfına varsayımsal fiyat şoku uygulayın.</p>{([{ k: 'stocks', name: 'Hisse Senetleri' }, { k: 'crypto', name: 'Kripto Varlıklar' }, { k: 'commodities', name: 'Emtia' }] as const).map(({ k, name }) => <label key={k} className="advanced-slider-label"><span>{name} <strong className={shocks[k] >= 0 ? 'positive' : 'negative'}>{percent(shocks[k])}</strong></span><input aria-label={`${name} senaryo değişimi`} type="range" min="-60" max="60" step="5" value={shocks[k]} onChange={(e) => setShocks((old) => ({ ...old, [k]: Number(e.target.value) }))}/></label>)}<div className="advanced-scenario-result"><small>SENARYO SONRASI DEĞER</small><strong>{formatMoney(simulatedValue)}</strong><span className={scenarioDelta >= 0 ? 'positive' : 'negative'}>{scenarioDelta >= 0 ? '+' : ''}{formatMoney(scenarioDelta)} ({percent((analysis?.totalValue ?? 0) ? scenarioDelta / analysis!.totalValue * 100 : 0)})</span></div><button className="button-ghost" onClick={() => setShocks({ stocks: -10, crypto: -25, commodities: 5 })}>Varsayılan senaryoya dön</button></section></div>
    <section className="panel advanced-main-panel"><div className="panel-heading"><div><h3>Varlık Dağılımı</h3><p>Mevcut pozisyon ağırlıkları ve hedef dengeleme tahmini.</p></div><button className="button-ghost" onClick={() => window.print()}>Raporu yazdır / PDF</button></div><div className="advanced-rebalance-head"><label>Örnek hedef ağırlık (%) <input className="advanced-input tiny" type="number" min="1" max="100" value={targetWeight} onChange={(e) => setTargetWeight(Math.min(100, Math.max(1, Number(e.target.value) || 1)))}/></label><span className="advanced-muted">Pozisyon başına örnek eşik; yatırım önerisi değildir.</span></div>{(analysis?.holdings ?? []).map((row) => { const weight = analysis?.totalValue ? row.currentValue / analysis.totalValue * 100 : 0; const difference = (targetWeight / 100) * (analysis?.totalValue ?? 0) - row.currentValue; return <div className="advanced-weight" key={row.id}><div><strong>{row.symbol}</strong><span>%{fmt(weight, 1)} • Hedef %{targetWeight}</span></div><div className="advanced-progress"><div style={{ width: `${Math.min(100, weight)}%`, background: row.color }}/></div><small className={difference >= 0 ? 'positive' : 'negative'}>{difference >= 0 ? '+' : ''}{formatMoney(difference)}</small></div>; })}{!analysis?.holdings.length && <p className="advanced-muted">Önce portföye varlık ekleyin.</p>}<p className="advanced-disclaimer">Hedef ağırlıkları birbirinden bağımsızdır; toplam hedeflerin %100 etmesi garanti edilmez. Bu tablo yalnızca matematiksel farkı gösterir.</p></section>
  </div>;

  if (view === 'assistant') return <div className="advanced-page"><div className="advanced-topline"><span>PORTFÖY ANALİSTİ</span><span>Finansal karar destek</span></div><div className="advanced-two-col"><section className="panel advanced-main-panel"><div className="analyst-header"><span className="analyst-avatar">✦</span><div><h3>Portfolia Analist</h3><p>Portföyündeki sayılara göre analitik açıklamalar al.</p></div><span className="small-tag">ANALİZ ASİSTANI</span></div><div className="analyst-conversation"><div className="analyst-message"><strong>Analiz asistanı</strong><p>Merhaba! Pozisyonların, maliyetlerin, varlık yoğunlaşması ve gerçekleşmemiş getirilerin hakkında sorular sorabilirsin. Yanıtlar yatırım tavsiyesi değildir.</p></div>{conversation.map((turn, index) => <div key={`${index}-${turn.role}`} className={`analyst-message ${turn.role === 'user' ? 'sent' : 'result'}`}><strong>{turn.role === 'user' ? 'Sorunuz' : turn.mode === 'ai' ? 'Model destekli yanıt' : 'Kurallı analiz'}</strong><p>{turn.content}</p></div>)}</div><div className="analyst-examples">{['Portföyümün en büyük riskleri nelerdir?', 'Hangi varlıklar kâr veya zarara en çok katkı yapıyor?', 'Kripto ağırlığım ne kadar?', 'Portföyüm ne kadar çeşitlendirilmiş?'].map((p) => <button key={p} onClick={() => setQuestion(p)}>{p}</button>)}</div>{conversation.length > 0 && <button className="analyst-clear" onClick={() => { if (window.confirm('Bu oturumdaki analiz konuşması silinsin mi?')) setConversation([]); }}>Konuşmayı temizle</button>}<div className="analyst-compose"><textarea aria-label="Analiz sorusu" rows={3} maxLength={350} value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Portföyünüz hakkında soru sorun..."/><button className="button-primary" onClick={() => void askAnalyst()} disabled={thinking || !question.trim()}>{thinking ? 'Analiz hazırlanıyor...' : 'Analiz oluştur →'}</button></div></section><section className="panel advanced-side-panel"><div className="advanced-label">ANALİZ SERVİSİ</div><h3>{aiState?.aiConfigured ? 'Yapay zekâ bağlantısı hazır' : 'Portföy analiz motoru'}</h3><div className={`analyst-service-status ${aiState?.aiConfigured ? 'connected' : ''}`}><span className="service-indicator" />{aiState?.aiProvider || 'Servis durumu kontrol ediliyor'}</div><p className="advanced-muted">{aiState?.aiConfigured ? 'Soruların portföy verileriyle birlikte dil modeline gönderilebilir. Yanıtlarda kullanılan mod ayrıca gösterilir.' : 'Şu an gerçek dil modeli bağlı değil. Analiz soruları sayısal, kural tabanlı motorla cevaplanır. Gerçek yapay zekâ için .env.local dosyasında OpenAI anahtarı veya yerel Ollama yapılandır.'}</p>{aiState?.modelAccessRequired && <label className="advanced-field">Yetkili erişim kodu<input className="advanced-input" type="password" value={aiAccess} onChange={(e) => saveCode(e.target.value)} autoComplete="off" placeholder="Kurulumda belirlediğiniz erişim kodu"/></label>}<div className="advanced-info-note"><strong>Gizlilik</strong><p>OpenAI etkinse soru ve portföy özeti sunucudan modele iletilir. Yerel model etkinse veriler kendi bilgisayarında işlenir. API anahtarları hiçbir zaman tarayıcıya gönderilmez.</p></div><div className="advanced-info-note"><strong>Veri kalitesi</strong><p>Eksik veya gecikmeli piyasa verileri analizleri etkileyebilir. Model yanıtları yatırım önerisi olarak kullanılmamalıdır.</p></div></section></div></div>;

  return <div className="advanced-page"><div className="advanced-topline"><span>AYARLAR VE VERİ YÖNETİMİ</span><span>Yerel veri saklama</span></div><div className="advanced-two-col"><section className="panel advanced-main-panel"><h3>Portföy Yönetimi</h3><p className="advanced-muted">Uygulama herhangi bir yatırım hesabına bağlanmaz. İşlemler cihazınızda saklanır.</p><div className="advanced-settings-actions"><button className="button-primary" onClick={exportJson}>JSON yedeğini indir</button><button className="button-ghost" onClick={exportCsv}>CSV dışa aktar</button><button className="button-ghost" onClick={() => importRef.current?.click()}>JSON / CSV içe aktar</button><button className="button-ghost" onClick={() => window.print()}>Raporu yazdır / PDF</button><input ref={importRef} className="visually-hidden" type="file" accept=".json,.csv,application/json,text/csv" onChange={(e) => void importFile(e)}/></div><div className="advanced-divider"/><div className="advanced-danger"><div><h4>Örnek portföyü yükle</h4><p>Mevcut pozisyonlarınızın yerini örnek veriler alır.</p></div><button className="button-ghost" onClick={() => { if (window.confirm('Mevcut pozisyonları örnek portföyle değiştirmek istiyor musunuz?')) { setHoldings(initialHoldings); toast('Örnek portföy yüklendi.'); } }}>Örnekleri yükle</button></div></section><section className="panel advanced-side-panel"><h3>Veri Kaynakları</h3><div className="advanced-status-row"><span>REST API</span><strong>Bağlantı yapılandırıldı</strong></div><div className="advanced-status-row"><span>Fiyat kaynağı</span><strong>{quoteState.mode === 'live' ? 'Tüm fiyatlar bağlı' : quoteState.mode === 'mixed' ? 'Kısmi veri' : 'Sağlayıcı bekleniyor'}</strong></div><div className="advanced-status-row"><span>Güncel kripto fiyat sayısı</span><strong>{quoteState.liveSymbols.length}</strong></div><div className="advanced-status-row"><span>Eksik / eski fiyat sayısı</span><strong>{quoteState.missingSymbols.length}</strong></div><div className="advanced-status-row"><span>Toplam pozisyon</span><strong>{holdings.length}</strong></div><p className="advanced-disclaimer">{quoteState.disclaimer}</p><p className="advanced-disclaimer">{assets.map(a => `${a.symbol}: ${quoteState.quotes[a.symbol]?.source || 'Veri yok'} (${quoteState.quotes[a.symbol]?.asOf ? new Date(quoteState.quotes[a.symbol].asOf!).toLocaleString('tr-TR') : 'zaman bilinmiyor'})`).join(' · ')}</p><button className="button-ghost" onClick={() => void refresh()}>Piyasa verisini yenile</button></section></div>
    <section className="panel advanced-main-panel"><div className="panel-heading"><div><h3>Pozisyon Düzenleyici</h3><p>Kaydettiğiniz miktar ve birim alış fiyatını güncelleyin.</p></div></div><div className="advanced-editor">{holdings.map((holding) => { const asset = assets.find((a) => a.id === holding.assetId); return <div key={holding.id} className="advanced-edit-row"><div><strong>{asset?.symbol || holding.assetId}</strong><small>{asset?.name || '—'}</small></div>{editId === holding.id ? <div className="advanced-edit-controls"><label>Miktar<input className="advanced-input" type="number" min="0.000000001" step="any" value={editQty} onChange={(e) => setEditQty(e.target.value)}/></label><label>Alış fiyatı<input className="advanced-input" type="number" min="0.01" step="any" value={editPrice} onChange={(e) => setEditPrice(e.target.value)}/></label><button className="button-primary" onClick={saveEdit}>Kaydet</button><button className="button-ghost" onClick={() => setEditId('')}>İptal</button></div> : <div className="advanced-edit-controls"><span>{fmt(holding.quantity, 6)} adet • {formatMoney(holding.buyPrice)}</span><button className="button-ghost" onClick={() => startEdit(holding.id, holding.quantity, holding.buyPrice)}>Düzenle</button></div>}</div>; })}{holdings.length === 0 && <p className="advanced-muted">Düzenlenecek pozisyon bulunmuyor.</p>}</div></section>
    <section className="panel advanced-main-panel"><h3>REST API & Entegrasyon</h3><div className="advanced-endpoints">{['GET /api/market', 'GET /api/history?asset=btc&days=30', 'POST /api/analyze', 'POST /api/insights', 'GET /api/health'].map((endpoint) => <code key={endpoint}>{endpoint}</code>)}</div><p className="advanced-disclaimer">API anahtarları yalnızca sunucu ortam değişkenlerinde saklanır. Uygulama verileri bu cihazda korunur; çok kullanıcılı SaaS girişi ve merkezi veritabanı bu sürümde yer almaz.</p></section>
  </div>;
}
