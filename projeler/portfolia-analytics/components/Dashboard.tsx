"use client";

import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import type { Allocation, AnalysisResult, AssetCategory, Holding, MarketAsset } from "@/lib/types";
import { initialHoldings } from "@/lib/market";
import type { QuoteInfo, QuoteMode } from "@/lib/live";
import { validateHoldings } from "@/lib/analytics";
import AdvancedWorkspace from "@/components/AdvancedWorkspace";

const STORAGE_KEY = "portfolia-holdings-v1";
const currency = (value: number) => new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY", maximumFractionDigits: 2 }).format(value);
const num = (value: number, digits = 2) => new Intl.NumberFormat("tr-TR", { maximumFractionDigits: digits }).format(value);
const signed = (value: number) => `${value >= 0 ? "+" : ""}${num(value)}%`;
const compact = (value: number) => new Intl.NumberFormat("tr-TR", { notation: "compact", maximumFractionDigits: 1 }).format(value);

function Icon({ name, size = 20, stroke = 1.8 }: { name: string; size?: number; stroke?: number }) {
  const common = { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: stroke, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true as const };
  const paths: Record<string, ReactNode> = {
    dashboard: <><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></>,
    wallet: <><rect x="3" y="6" width="18" height="14" rx="3"/><path d="M3 9V6a3 3 0 0 1 3-3h12"/><path d="M16 13h5"/><circle cx="16" cy="13" r=".5" fill="currentColor"/></>,
    code: <><path d="m8 8-4 4 4 4M16 8l4 4-4 4M14 4l-4 16"/></>,
    arrow: <><path d="M4 12h16m-7-7 7 7-7 7"/></>,
    trend: <><path d="m3 17 6-6 4 4 8-8"/><path d="M15 7h6v6"/></>,
    trendDown: <><path d="m3 7 6 6 4-4 8 8"/><path d="M15 17h6v-6"/></>,
    layers: <><path d="m12 2 9 5-9 5-9-5 9-5ZM3 12l9 5 9-5M3 17l9 5 9-5"/></>,
    activity: <><path d="M3 12h4l3-8 4 16 3-8h4"/></>,
    plus: <><path d="M12 5v14M5 12h14"/></>,
    x: <><path d="M18 6 6 18M6 6l12 12"/></>,
    trash: <><path d="M3 6h18M8 6V4h8v2M6 6l1 15h10l1-15M10 10v7M14 10v7"/></>,
    search: <><circle cx="10.7" cy="10.7" r="6.5"/><path d="m16 16 5 5"/></>,
    chevron: <><path d="m6 9 6 6 6-6"/></>,
    check: <><path d="m5 12 4 4L19 6"/></>,
    refresh: <><path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.6 9a7 7 0 0 1 12-2L20 12M4 12l2.4 5A7 7 0 0 0 18 15"/></>,
    info: <><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7h.01"/></>,
    menu: <><path d="M4 6h16M4 12h16M4 18h16"/></>,
    external: <><path d="M13 5h6v6M19 5l-9 9"/><path d="M19 14v5H5V5h5"/></>,
    shield: <><path d="m12 22 8-4V6l-8-4-8 4v12l8 4Z"/><path d="m9 12 2 2 4-4"/></>,
    clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
  };
  return <svg {...common}>{paths[name] ?? paths.dashboard}</svg>;
}

function AssetGlyph({ asset, size = "normal" }: { asset: Pick<MarketAsset, "symbol" | "color">; size?: "normal" | "small" }) {
  return <span className={`asset-glyph ${size === "small" ? "asset-glyph-small" : ""}`} style={{ background: `${asset.color}20`, color: asset.color }}>
    {asset.symbol === "BTC" ? "₿" : asset.symbol === "ETH" ? "Ξ" : asset.symbol === "XAU" ? "◈" : asset.symbol.slice(0, 1)}
  </span>;
}

function ValueComparison({ analysis }: { analysis: AnalysisResult | null }) {
  if (!analysis) return <div className="loading-area">Hesaplama hazırlanıyor...</div>;
  if (!analysis.pricedPositions) return <div className="empty-value-state"><strong>Değerleme için veri bekleniyor</strong><p>Veri sağlayıcısı geçerli fiyat sunduğunda maliyet ve güncel değer karşılaştırılacak.</p></div>;
  const entries = [
    { label: 'Alış maliyeti', value: analysis.totalCost, color: '#8596b4' },
    { label: 'Güncel değer', value: analysis.totalValue, color: '#77aaff' },
  ];
  const max = Math.max(analysis.totalCost, analysis.totalValue, 1);
  return <div className="value-comparison">
    {entries.map(entry => <div className="value-comparison-row" key={entry.label}>
      <div className="value-comparison-label"><span>{entry.label}</span><strong>{currency(entry.value)}</strong></div>
      <div className="value-comparison-track"><div style={{ width: `${entry.value / max * 100}%`, background: entry.color }}/></div>
    </div>)}
    <div className="value-comparison-footnote">Yalnızca fiyatı doğrulanabilen {analysis.pricedPositions} pozisyon karşılaştırılır. Bu bir tarihsel getiri grafiği değildir.</div>
  </div>;
}

function Donut({ allocation }: { allocation: Allocation[] }) {
  let sum = 0;
  const parts = allocation.map((entry) => {
    const start = sum;
    sum += entry.percent;
    return `${entry.color} ${start}% ${sum}%`;
  });
  return <div className="donut" style={{ background: `conic-gradient(${parts.length ? parts.join(", ") : "#273247 0% 100%"})` }} role="img" aria-label={allocation.map((a) => `${a.category}: ${num(a.percent, 1)} yüzde`).join(", ") || "Boş portföy"}>
    <div className="donut-hole"><span>DAĞILIM</span><strong>{allocation.length}</strong><small>kategori</small></div>
  </div>;
}

function Stat({ icon, label, value, detail, detailClass }: { icon: string; label: string; value: string; detail: string; detailClass?: string }) {
  return <article className="stat-card"><div className="stat-head"><span>{label}</span><span className="stat-icon"><Icon name={icon} size={19}/></span></div><strong>{value}</strong><span className={`stat-detail ${detailClass ?? ""}`}>{detail}</span></article>;
}

const emptyFilter = "Tümü" as const;
type Filter = typeof emptyFilter | AssetCategory;
type Tab = "overview" | "assets" | "market" | "analytics" | "assistant" | "settings" | "api";

export default function Dashboard() {
  const [tab, setTab] = useState<Tab>("overview");
  const [market, setMarket] = useState<MarketAsset[]>([]);
  const [quoteState, setQuoteState] = useState<{mode: QuoteMode; liveSymbols: string[]; quotes: Record<string, QuoteInfo>; missingSymbols: string[]; updatedAt: string; disclaimer: string}>({ mode: "unavailable", liveSymbols: [], quotes: {}, missingSymbols: [], updatedAt: "", disclaimer: "Fiyatlar yükleniyor." });
  const [holdings, setHoldings] = useState<Holding[]>(initialHoldings);
  const [hydrated, setHydrated] = useState(false);
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [filter, setFilter] = useState<Filter>("Tümü");
  const [query, setQuery] = useState("");
  const [modal, setModal] = useState(false);
  const [formAsset, setFormAsset] = useState("thyao");
  const [formQuantity, setFormQuantity] = useState("");
  const [formPrice, setFormPrice] = useState("");
  const [formError, setFormError] = useState("");
  const [toast, setToast] = useState("");
  const [mobileMenu, setMobileMenu] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    try {
      const value = window.localStorage.getItem(STORAGE_KEY);
      if (value !== null) {
        const saved: unknown = JSON.parse(value);
        if (validateHoldings(saved)) setHoldings(saved);
      }
    } catch { /* invalid local data: use example portfolio */ }
    setHydrated(true);
    void refreshMarket();
    const handleVisibility = () => { if (document.visibilityState === 'visible') void refreshMarket(); };
    const interval = window.setInterval(() => { if (document.visibilityState === 'visible') void refreshMarket(); }, 60_000);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => { window.clearInterval(interval); document.removeEventListener('visibilitychange', handleVisibility); };
  }, []);

  useEffect(() => {
    if (!hydrated || market.length === 0) return;
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(holdings)); } catch { /* disabled storage: state still works */ }
    let active = true;
    setBusy(true);
    fetch("/api/analyze", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ holdings }) })
      .then(async (response) => { const result = await response.json(); if (!response.ok) throw new Error(result.error || "Analiz yapılamadı."); return result as { data: AnalysisResult }; })
      .then((result) => { if (active) { setAnalysis(result.data); setError(""); setBusy(false); } })
      .catch((cause: unknown) => { if (active) { setError(cause instanceof Error ? cause.message : "Analiz hatası."); setBusy(false); } });
    return () => { active = false; };
  }, [holdings, market, hydrated]);

  useEffect(() => {
    if (!modal && !mobileMenu) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') { setModal(false); setMobileMenu(false); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modal, mobileMenu]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 2800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  async function refreshMarket(selectedSymbol?: string) {
    setRefreshing(true);
    try {
      // Prioritize real prices for holdings and the symbol being inspected; do not request all 100 at once.
      const saved = (() => { try { const raw = localStorage.getItem(STORAGE_KEY); return raw ? JSON.parse(raw) as unknown : null; } catch { return null; } })();
      const focusHoldings = validateHoldings(saved) ? saved : holdings;
      const symbols = [...new Set([...focusHoldings.map(h => h.assetId.toUpperCase()), ...(selectedSymbol ? [selectedSymbol] : [])])].slice(0, 20);
      const url = `/api/market?symbols=${encodeURIComponent(symbols.join(','))}`;
      const response = await fetch(url, { cache: "no-store" });
      if (!response.ok) throw new Error("Piyasa API yanıt vermedi.");
      const result = await response.json() as { data: MarketAsset[]; mode: QuoteMode; liveSymbols: string[]; quotes: Record<string, QuoteInfo>; missingSymbols: string[]; updatedAt: string; disclaimer: string };
      if (!Array.isArray(result.data)) throw new Error("Beklenmeyen API yanıtı.");
      setMarket(result.data);
      setQuoteState({ mode: result.mode, liveSymbols: result.liveSymbols || [], quotes: result.quotes || {}, missingSymbols: result.missingSymbols || [], updatedAt: result.updatedAt, disclaimer: result.disclaimer });
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Veri alınamadı.");
      // Previous quotes cannot remain labeled up-to-date after the provider request fails.
      setMarket(previous => previous.map(asset => ({ ...asset, price: 0, change24h: 0, changeKnown: false, history: [] })));
      setQuoteState(previous => ({ ...previous, mode: 'unavailable', liveSymbols: [], missingSymbols: previous.quotes ? Object.keys(previous.quotes) : [], quotes: Object.fromEntries(Object.entries(previous.quotes).map(([symbol, q]) => [symbol, { ...q, status: 'unavailable' as const }])), disclaimer: 'Veri sağlayıcısına erişilemiyor. Değerleme durduruldu.' }));
      setBusy(false);
    } finally { setRefreshing(false); }
  }

  const visibleRows = useMemo(() => (analysis?.holdings ?? []).filter((row) => {
    const matchesFilter = filter === "Tümü" || row.category === filter;
    const matchesSearch = `${row.symbol} ${row.name}`.toLocaleLowerCase("tr-TR").includes(query.toLocaleLowerCase("tr-TR"));
    return matchesFilter && matchesSearch;
  }), [analysis, filter, query]);

  const selectedAsset = market.find((asset) => asset.id === formAsset);

  function openModal() {
    if (market.length === 0) return;
    setFormAsset(market[0].id); setFormQuantity(""); setFormPrice(market[0].price > 0 ? String(market[0].price) : ""); setFormError(""); setModal(true);
  }

  function submitHolding(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const quantity = Number(formQuantity);
    const buyPrice = Number(formPrice);
    if (!market.some((asset) => asset.id === formAsset) || !Number.isFinite(quantity) || !Number.isFinite(buyPrice) || quantity <= 0 || buyPrice <= 0 || quantity > 1e9 || buyPrice > 1e12) {
      setFormError("Geçerli bir varlık, pozitif miktar ve alış fiyatı girin."); return;
    }
    const id = `holding-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setHoldings((current) => [...current, { id, assetId: formAsset, quantity, buyPrice }]);
    setModal(false); setToast("Yeni varlık portföye eklendi.");
  }

  function changeTab(next: Tab) { setTab(next); setMobileMenu(false); }
  function resetDemo() { if (!window.confirm('Mevcut pozisyonları örnek portföyle değiştirmek istiyor musunuz?')) return; setHoldings(initialHoldings); setFilter("Tümü"); setQuery(""); setToast("Örnek portföy geri yüklendi."); }
  function removeHolding(id: string) { if (!window.confirm('Bu yatırım pozisyonunu silmek istiyor musunuz?')) return; setHoldings((current) => current.filter((row) => row.id !== id)); setToast("Varlık portföyden kaldırıldı."); }

  return <div className="app-shell">
    <aside className={`sidebar ${mobileMenu ? "sidebar-open" : ""}`}>
      <a className="brand" href="/" onClick={(event) => { event.preventDefault(); changeTab("overview"); }}><span className="brand-mark"><Icon name="layers" size={23} stroke={2.2}/></span><span>portfolia<span className="brand-dot">.</span><small>PORTFÖY TAKİBİ</small></span></a>
      <div className="sidebar-title">ÇALIŞMA ALANI</div>
      <nav className="main-nav" aria-label="Ana menü">
        <button onClick={() => changeTab("overview")} className={tab === "overview" ? "active" : ""}><Icon name="dashboard"/><span>Genel Bakış</span></button>
        <button onClick={() => changeTab("assets")} className={tab === "assets" ? "active" : ""}><Icon name="wallet"/><span>Portföy Varlıkları</span></button>
        <button onClick={() => changeTab("market")} className={tab === "market" ? "active" : ""}><Icon name="trend"/><span>Piyasa Radarı</span></button>
        <button onClick={() => changeTab("analytics")} className={tab === "analytics" ? "active" : ""}><Icon name="activity"/><span>Risk ve Analiz</span></button>
        <button onClick={() => changeTab("assistant")} className={tab === "assistant" ? "active" : ""}><Icon name="layers"/><span>Akıllı Analist</span></button>
        <button onClick={() => changeTab("settings")} className={tab === "settings" ? "active" : ""}><Icon name="shield"/><span>Ayarlar ve Veriler</span></button>
        <button onClick={() => changeTab("api")} className={tab === "api" ? "active" : ""}><Icon name="code"/><span>REST API</span></button>
      </nav>
      <div className="side-bottom"><div className="side-help"><span><Icon name="shield" size={18}/></span><strong>Kaynağı doğrulanmış fiyatlar</strong><p>Eksik veya eski fiyatlar portföy değerine dahil edilmez.</p></div><div className="side-profile"><span className="avatar">P</span><div><strong>Yerel Portföy</strong><small>Veriler bu tarayıcıda saklanır</small></div><span className="online-dot"/></div></div>
    </aside>

    <main className="main-area">
      <header className="topbar"><button className="mobile-menu" aria-label="Menüyü aç" onClick={() => setMobileMenu((v) => !v)}><Icon name="menu"/></button><span className="breadcrumb">Çalışma Alanı <span>/</span> <strong>{({ overview: "Genel Bakış", assets: "Portföy Varlıkları", market: "Piyasa Radarı", analytics: "Risk ve Analiz", assistant: "Akıllı Analist", settings: "Ayarlar ve Veriler", api: "REST API" } as Record<Tab,string>)[tab]}</strong></span><div className="top-actions"><span className="demo-pill"><span className={`live-dot ${quoteState.mode !== "live" ? "not-live" : ""}`}/> {quoteState.mode === "unavailable" ? "VERİ BEKLENİYOR" : quoteState.mode === "mixed" ? "KISMİ PİYASA VERİSİ" : "FİYATLAR BAĞLI"}</span><span className="top-avatar">P</span></div></header>

      <div className="content">
        <div className="page-heading"><div><div className="eyebrow">YATIRIM ANALİZ PLATFORMU</div><h1>{({ overview: "Portföy Genel Bakış", assets: "Portföy Varlıkları", market: "Piyasa Radarı", analytics: "Risk ve Performans", assistant: "Akıllı Portföy Analisti", settings: "Ayarlar ve Veri Yönetimi", api: "REST API Entegrasyonu" } as Record<Tab,string>)[tab]}</h1><p>{({ overview: "Yatırımlarını tek merkezde izle, analiz et ve değerlendirmelerini güçlendir.", assets: "Pozisyonlarını, maliyetlerini ve fiyat değişimlerini yönet.", market: "Varlıkları karşılaştır, güncel kaynakları izle ve izleme listeni yönet.", analytics: "Portföy ağırlıklarını, yoğunlaşmayı ve olasılık senaryolarını incele.", assistant: "Verilere dayalı sorular sor, anlaşılır analizler al.", settings: "Portföyünü yedekle, içe aktar ve mevcut kayıtları düzenle.", api: "Türkçe açıklamalı HTTP ve JSON servislerini incele." } as Record<Tab,string>)[tab]}</p></div><button className="button-primary" onClick={openModal} disabled={market.length === 0}><Icon name="plus" size={18}/> Varlık Ekle</button></div>

        <div className="price-status-bar" role="status">
          <div className="price-status-copy"><span className={`source-dot ${quoteState.mode === 'live' ? '' : 'source-down'}`}/><div><strong>{quoteState.mode === 'live' ? 'Piyasa bağlantısı etkin' : quoteState.mode === 'mixed' ? 'Kısmi piyasa verisi' : 'Piyasa verisi bekleniyor'}</strong><small>Fiyat kontrolü: 60 saniyede bir · Son sorgu: {quoteState.updatedAt ? new Date(quoteState.updatedAt).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) : '—'}</small></div></div>
          <button type="button" className="button-ghost" onClick={() => void refreshMarket()} disabled={refreshing} aria-label="Piyasa fiyatlarını yeniden kontrol et"><Icon name="refresh" size={16}/>{refreshing ? 'Güncelleniyor...' : 'Fiyatları Yenile'}</button>
        </div>
        {analysis?.isPartial && <div className="data-quality-alert" role="status"><Icon name="info" size={18}/><span><strong>Eksik fiyat nedeniyle kısmi değerleme:</strong> {analysis.missingPrices.join(', ')}. Toplam değer, getiri ve risk yalnızca fiyatı alınabilen pozisyonları kapsar.</span></div>}
        {error && <div className="error-banner" role="alert"><Icon name="info" size={19}/><span>{error} Sayfayı yenileyerek tekrar deneyebilirsin.</span><button onClick={() => window.location.reload()}>Yenile</button></div>}

        {(tab === "market" || tab === "analytics" || tab === "assistant" || tab === "settings") && <AdvancedWorkspace view={tab} assets={market} analysis={analysis} holdings={holdings} setHoldings={setHoldings} quoteState={quoteState} refresh={refreshMarket} toast={setToast} />}

        {tab === "overview" && <>
          <div className="hero"><div className="hero-copy"><span className="hero-label"><span className="hero-sparkle">✦</span> PORTFÖY ÖZETİ</span><h2>Yatırımların,<br/><span>tek bir yerde.</span></h2><p>Tüm varlıkların, getirilerin ve portföy dağılımın tek ekranda.</p><button className="hero-link" onClick={() => changeTab("assets")}>Portföyümü görüntüle <Icon name="arrow" size={17}/></button></div><div className="hero-decoration" aria-hidden="true"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="floating-chart"><span>PERFORMANS</span><div className="mini-bars">{[20, 35, 28, 55, 43, 68, 58, 84, 78, 97].map((h, i) => <i key={i} style={{ height: `${h}%` }}/>)}</div><strong>ANALİZ</strong></div></div></div>
          <section className="stat-grid" aria-label="Özet istatistikler">
            <Stat icon="wallet" label="Portföy Değeri" value={analysis?.pricedPositions ? currency(analysis.totalValue) : '—'} detail={analysis?.isPartial ? 'Kısmi değerleme' : 'Güncel piyasa fiyatlarıyla'} />
            <Stat icon="trend" label="Gerçekleşmemiş Kâr / Zarar" value={analysis?.pricedPositions ? currency(analysis.totalProfit) : '—'} detail={analysis?.pricedPositions ? `${signed(analysis.totalProfitPercent)} toplam getiri` : 'Piyasa fiyatı bekleniyor'} detailClass={(analysis?.totalProfit ?? 0) >= 0 ? 'positive' : 'negative'} />
            <Stat icon="activity" label="Son Fiyat Değişimi" value={analysis?.changeCoverage ? currency(analysis.dayChange) : '—'} detail={analysis?.changeCoverage ? `${signed(analysis.dayChangePercent)} · ${analysis.changeCoverage}/${analysis.pricedPositions} pozisyon` : 'Değişim verisi bekleniyor'} detailClass={(analysis?.dayChange ?? 0) >= 0 ? 'positive' : 'negative'} />
            <Stat icon="layers" label="Portföydeki Pozisyonlar" value={`${analysis?.activeAssets ?? 0}`} detail={`${analysis?.pricedPositions ?? 0} pozisyon fiyatlandı`} />
          </section>
          <div className="dashboard-grid"><section className="panel performance-panel"><div className="panel-heading"><div><h3>Maliyet ve Güncel Değer</h3><p>Alış maliyetine göre anlık değerleme karşılaştırması</p></div><span className="small-tag">MEVCUT POZİSYONLAR</span></div><ValueComparison analysis={analysis}/></section>
          <section className="panel allocation-panel"><div className="panel-heading"><div><h3>Varlık Dağılımı</h3><p>Yatırım türlerine göre dağılım</p></div><span className="panel-more"><Icon name="layers" size={18}/></span></div><Donut allocation={analysis?.allocation ?? []}/><div className="legend">{(analysis?.allocation ?? []).map((entry) => <div className="legend-row" key={entry.category}><span className="legend-name"><i style={{ backgroundColor: entry.color }}/>{entry.category}</span><span><strong>{num(entry.percent, 1)}%</strong><small>{currency(entry.value)}</small></span></div>)}</div>{(analysis?.allocation.length ?? 0) === 0 && <p className="muted-center">Henüz varlık bulunmuyor.</p>}</section></div>
          <div className="bottom-grid"><section className="panel"><div className="panel-heading"><div><h3>Portföyüm</h3><p>En yüksek değere sahip pozisyonların</p></div><button className="text-action" onClick={() => changeTab("assets")}>Tümünü Gör <Icon name="arrow" size={15}/></button></div><HoldingTable rows={(analysis?.holdings ?? []).slice(0, 4)} compactMode/></section><section className="panel market-panel"><div className="panel-heading"><div><h3>Piyasa Takibi</h3><p>Kaynak doğrulamalı fiyatlar</p></div><span className="small-tag">{quoteState.mode === "live" ? "VERİLER BAĞLI" : quoteState.mode === "mixed" ? "KISMİ VERİ" : "VERİ YOK"}</span></div><div className="market-list">{market.slice(0, 4).map((asset) => <div className="market-row" key={asset.id}><AssetGlyph asset={asset} size="small"/><div><strong>{asset.symbol}</strong><small>{asset.name}</small></div><span className="market-price"><strong>{asset.price > 0 ? currency(asset.price) : "Veri yok"}</strong><small className={asset.price > 0 ? (asset.change24h >= 0 ? "positive" : "negative") : ""}>{asset.price > 0 && asset.changeKnown ? signed(asset.change24h) : "Değişim yok"}</small></span></div>)}</div></section></div>
        </>}

        {tab === "assets" && <><div className="assets-banner"><div><span className="eyebrow">PORTFÖY YÖNETİMİ</span><h2>{analysis?.activeAssets ?? 0} yatırım pozisyonu</h2><p>Alış maliyetlerini düzenli takip et. Verilerin bu tarayıcıda saklanır.</p></div><button onClick={resetDemo} className="button-ghost"><Icon name="refresh" size={17}/> Örnek Portföyü Sıfırla</button></div><section className="panel assets-panel"><div className="table-tools"><div className="search-field"><Icon name="search" size={18}/><input aria-label="Varlık ara" placeholder="Varlık veya sembol ara..." value={query} onChange={(event) => setQuery(event.target.value)}/></div><div className="filter-row">{(["Tümü", "Hisse", "Kripto", "Emtia"] as Filter[]).map((category) => <button key={category} onClick={() => setFilter(category)} className={filter === category ? "selected" : ""}>{category}</button>)}</div></div><HoldingTable rows={visibleRows} onDelete={removeHolding}/></section><div className="footnote"><Icon name="info" size={16}/> Piyasa fiyatları sağlayıcıya göre gecikmeli olabilir. Kesin işlem fiyatını aracı kurumdan doğrulayın.</div></>}

        {tab === "api" && <section className="api-grid"><div className="panel api-intro"><div className="api-large-icon"><Icon name="code" size={29}/></div><h2>Çalışan REST API</h2><p>Bu uygulama Next.js sunucu yönlendirme altyapısını kullanır. Arayüz verileri HTTP üzerinden JSON olarak alır ve portföy analizlerini API tarafında hesaplar.</p><div className="tech-list"><span>Next.js</span><span>TypeScript</span><span>REST</span><span>JSON</span></div><div className="api-note"><Icon name="shield" size={19}/><span>Bazı veri kaynakları API anahtarı ve lisans gerektirir. Kripto verileri CoinGecko; BIST ve altın uygun API erişimiyle Twelve Data üzerinden alınır.</span></div></div><div className="panel endpoint-panel"><h3>API Uç Noktaları</h3><div className="endpoint"><div><span className="method get">GET</span><code>/api/market</code></div><p>Desteklenen varlıkların sağlayıcı fiyatlarını, güncellik durumunu ve kaynak bilgisini JSON olarak döndürür.</p><a href="/api/market" target="_blank" rel="noopener noreferrer">JSON yanıtını aç <Icon name="external" size={14}/></a></div><div className="endpoint"><div><span className="method post">POST</span><code>/api/analyze</code></div><p>Gönderilen pozisyonları doğrular; toplam değer, maliyet, kâr-zarar, kategori dağılımı ve performans verilerini hesaplar.</p><pre>{`{\n  "holdings": [\n    {\n      "id": "pozisyon-1",\n      "assetId": "thyao",\n      "quantity": 10,\n      "buyPrice": 280\n    }\n  ]\n}`}</pre></div></div><div className="panel api-code-panel"><h3>Nasıl test edilir?</h3><p>Tarayıcıdan GET isteğini açabilir, terminalde aşağıdaki POST örneğini deneyebilirsin.</p><pre>{`curl -X POST http://localhost:3000/api/analyze \\\n  -H "Content-Type: application/json" \\\n  -d '{"holdings":[{"id":"test-1","assetId":"thyao","quantity":10,"buyPrice":280}]}'`}</pre><p className="api-tip">Portföy verilerin yalnızca bu tarayıcıda saklanır; sunucuda kalıcı bir hesap oluşturulmaz.</p></div></section>}

        <footer className="footer"><span>© 2026 Portfolia · Yatırım analizi ve portföy takibi</span><span><span className="status-circle"/> API {error ? "bağlantı sorunu" : market.length ? "aktif" : "bekleniyor"} · {quoteState.mode === "unavailable" ? "Fiyat sağlayıcısı bekleniyor" : "Piyasa otomatik yenileniyor"}</span></footer>
      </div>
    </main>

    {modal && <div className="modal-backdrop" onMouseDown={(event) => { if (event.currentTarget === event.target) setModal(false); }}><div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-heading"><div className="modal-head"><div><div className="eyebrow">PORTFÖY İŞLEMİ</div><h2 id="modal-heading">Yeni Varlık Ekle</h2><p>Varlığını ve alış maliyetini girerek pozisyon oluştur.</p></div><button className="icon-button" onClick={() => setModal(false)} aria-label="Kapat"><Icon name="x"/></button></div><form onSubmit={submitHolding}><label>Yatırım Varlığı<select value={formAsset} onChange={(event) => { const asset = market.find((row) => row.id === event.target.value); setFormAsset(event.target.value); if (asset) { setFormPrice(asset.price > 0 ? String(asset.price) : ""); if (asset.category === "Hisse") void refreshMarket(asset.symbol); } }}>{market.map((asset) => <option value={asset.id} key={asset.id}>{asset.symbol} — {asset.name}</option>)}</select></label><div className="form-grid"><label>Miktar<input type="number" step="any" min="0.00000001" max="1000000000" placeholder="Örn. 10" value={formQuantity} onChange={(event) => setFormQuantity(event.target.value)} required autoFocus/></label><label>Birim alış fiyatı (₺)<input type="number" step="any" min="0.01" max="1000000000000" placeholder="Örn. 250" value={formPrice} onChange={(event) => setFormPrice(event.target.value)} required/></label></div><div className="form-preview"><span>Son alınan piyasa fiyatı</span><strong>{selectedAsset?.price ? currency(selectedAsset.price) : "Veri yok"}</strong></div>{formError && <p className="form-error" role="alert">{formError}</p>}<div className="form-buttons"><button type="button" className="button-ghost" onClick={() => setModal(false)}>Vazgeç</button><button type="submit" className="button-primary"><Icon name="plus" size={17}/> Portföye Ekle</button></div></form></div></div>}
    {toast && <div className="toast" role="status"><Icon name="check" size={18}/>{toast}</div>}
    {mobileMenu && <button className="mobile-scrim" aria-label="Menüyü kapat" onClick={() => setMobileMenu(false)}/>}
  </div>;
}

function HoldingTable({ rows, onDelete, compactMode = false }: { rows: AnalysisResult["holdings"]; onDelete?: (id: string) => void; compactMode?: boolean }) {
  return <div className="table-scroll"><table className="holdings-table"><thead><tr><th>VARLIK</th><th>MİKTAR</th><th>GÜNCEL DEĞER</th><th>KÂR / ZARAR</th>{onDelete && <th aria-label="İşlemler"/>}</tr></thead><tbody>{rows.length ? rows.map((row) => <tr key={row.id}><td><div className="holding-name"><AssetGlyph asset={row} size={compactMode ? "small" : "normal"}/><div><strong>{row.symbol}</strong><span>{row.name}</span></div></div></td><td className="numeric muted-cell">{num(row.quantity, 6)}</td><td className="numeric"><strong>{row.hasPrice ? currency(row.currentValue) : "Veri yok"}</strong></td><td className="numeric"><span className={`gain-value ${row.profit >= 0 ? "positive" : "negative"}`}>{row.hasPrice ? signed(row.profitPercent) : "—"}</span></td>{onDelete && <td className="action-cell"><button title="Varlığı sil" aria-label={`${row.symbol} pozisyonunu sil`} className="delete-button" onClick={() => onDelete(row.id)}><Icon name="trash" size={17}/></button></td>}</tr>) : <tr><td className="empty-table" colSpan={onDelete ? 5 : 4}>Gösterilecek varlık yok. Yeni varlık ekleyebilirsin.</td></tr>}</tbody></table></div>;
}
