import type { AnalysisResult } from './types';

export interface Insight {
  id: string;
  title: string;
  body: string;
  tone: 'info' | 'positive' | 'warning';
}

export interface RiskSummary {
  largestWeight: number;
  largestSymbol: string;
  concentrationIndex: number;
  diversificationScore: number;
  biggestWinner: string;
  biggestLoser: string;
}

export function getRiskSummary(analysis: AnalysisResult): RiskSummary {
  const total = analysis.totalValue;
  const weighted = analysis.holdings.filter(row => row.hasPrice).map((row) => ({
    ...row,
    weight: total > 0 ? (row.currentValue / total) * 100 : 0,
  }));
  const hhi = weighted.reduce((sum, row) => sum + Math.pow(row.weight / 100, 2), 0);
  const idealHhi = weighted.length ? 1 / weighted.length : 1;
  const normalized = weighted.length > 1 ? (hhi - idealHhi) / (1 - idealHhi) : 1;
  const sortedByProfit = [...weighted].sort((a, b) => b.profit - a.profit);
  return {
    largestWeight: weighted.length ? Math.max(...weighted.map((row) => row.weight)) : 0,
    largestSymbol: [...weighted].sort((a, b) => b.weight - a.weight)[0]?.symbol || '—',
    concentrationIndex: Math.round(hhi * 10_000),
    diversificationScore: weighted.length ? Math.round(Math.max(0, Math.min(100, (1 - normalized) * 100))) : 0,
    biggestWinner: sortedByProfit[0]?.symbol || '—',
    biggestLoser: sortedByProfit.at(-1)?.symbol || '—',
  };
}

export function buildInsights(analysis: AnalysisResult): Insight[] {
  if (!analysis.holdings.length) return [{ id: 'empty', title: 'Portföy boş', body: 'Analiz oluşturmak için en az bir varlık ekleyin.', tone: 'info' }];
  if (!analysis.pricedPositions) return [{ id: 'missing', title: 'Piyasa verisi bekleniyor', body: 'Fiyat sağlayıcıları henüz geçerli veri sunmadığı için portföy risk ve getiri analizleri hesaplanamıyor.', tone: 'warning' }];
  const risk = getRiskSummary(analysis);
  const result: Insight[] = [];
  if (analysis.isPartial) result.push({
    id: 'incomplete', title: 'Eksik piyasa verisi',
    body: `${analysis.missingPrices.join(', ')} için geçerli fiyat alınamadı. Görünen portföy değeri ve analiz yalnızca fiyatı bulunan pozisyonları kapsar.`,
    tone: 'warning',
  });
  result.push({
    id: 'concentration', title: risk.largestWeight > 45 ? 'Yoğunlaşma uyarısı' : 'Varlık dağılımı',
    body: `En yüksek pozisyon ${risk.largestSymbol} ve portföyün %${risk.largestWeight.toFixed(1)}'ini oluşturuyor. ${risk.largestWeight > 45 ? 'Tek varlığa duyarlılık görece yüksek.' : 'Tek varlık ağırlığını düzenli izleyin.'}`,
    tone: risk.largestWeight > 45 ? 'warning' : 'info',
  });
  const crypto = analysis.allocation.find((a) => a.category === 'Kripto');
  if (crypto) result.push({
    id: 'crypto', title: 'Kripto maruziyeti',
    body: `Portföyün %${crypto.percent.toFixed(1)}'i kripto varlıklardan oluşuyor. Bu oran yüksek volatilite ihtimalini etkileyebilir.`,
    tone: crypto.percent > 35 ? 'warning' : 'info',
  });
  result.push({
    id: 'performance', title: analysis.totalProfit >= 0 ? 'Pozitif toplam getiri' : 'Negatif toplam getiri',
    body: `Maliyet bazlı gerçekleşmemiş sonuç %${analysis.totalProfitPercent.toFixed(2)}. Bu hesaplama ücret, vergi, temettü ve kur etkilerini içermez.`,
    tone: analysis.totalProfit >= 0 ? 'positive' : 'warning',
  });
  result.push({
    id: 'diversify', title: 'Çeşitlendirme göstergesi',
    body: `Dağılım skoru ${risk.diversificationScore}/100 (yalnızca pozisyon ağırlıklarına göre hesaplanan basit bir göstergedir). Korelasyon, gerçek piyasa riski ve önerilen dağılım değildir.`,
    tone: 'info',
  });
  return result;
}

export function answerWithoutAI(analysis: AnalysisResult, question: string): string {
  const q = question.toLocaleLowerCase('tr-TR');
  const caveat = analysis.isPartial ? ` Uyarı: ${analysis.missingPrices.join(', ')} fiyatı eksik olduğundan analiz kısmi.` : '';
  const risk = getRiskSummary(analysis);
  if (!analysis.holdings.length) return 'Henüz portföy verisi bulunmuyor. Önce bir pozisyon ekleyin.';
  if (!analysis.pricedPositions) return 'Piyasa fiyatı alınamadığı için henüz güvenilir portföy analizi yapılamıyor. Veri sağlayıcı bağlantılarını kontrol edin.';
  if (/risk|tehlike|yoğun|dağılı|çeşit/.test(q)) {
    return `Kural bazlı değerlendirme: En büyük pozisyon ${risk.largestSymbol} (%${risk.largestWeight.toFixed(1)}). Çeşitlendirme skoru ${risk.diversificationScore}/100. Bu skor korelasyonu veya ileriye dönük kayıp olasılığını ölçmez.${caveat}`;
  }
  if (/getiri|kâr|kar|zarar|kazanç|performans/.test(q)) {
    return `Kural bazlı değerlendirme: Portföyün gerçekleşmemiş toplam sonucu ${analysis.totalProfitPercent.toFixed(2)}%. En yüksek parasal katkı ${risk.biggestWinner} varlığından geliyor. Hesaplamalar vergileri ve komisyonları içermez.${caveat}`;
  }
  if (/kripto|bitcoin|btc|ethereum|eth/.test(q)) {
    const crypto = analysis.allocation.find((a) => a.category === 'Kripto');
    return `Kural bazlı değerlendirme: Kripto ağırlığınız %${(crypto?.percent || 0).toFixed(1)}. Fiyatlar sağlayıcıya göre gecikmeli olabilir; işlem öncesi doğrulanmalıdır.${caveat}`;
  }
  return `Kural bazlı özet: Portföyde ${analysis.activeAssets} pozisyon bulunuyor, en büyük ağırlık ${risk.largestSymbol} (%${risk.largestWeight.toFixed(1)}), toplam maliyet bazlı getiri %${analysis.totalProfitPercent.toFixed(2)}. Serbest doğal dil yorumları için yönetici tarafından model bağlantısı etkinleştirilebilir.${caveat}`;
}
