import type { AnalysisResult, AssetCategory, Holding, HoldingAnalysis, MarketAsset } from "./types";

const categories: { category: AssetCategory; color: string }[] = [
  { category: "Hisse", color: "#7c71e8" },
  { category: "Kripto", color: "#42b99d" },
  { category: "Emtia", color: "#efbd6b" },
];

export function analyzePortfolio(holdings: Holding[], assets: MarketAsset[]): AnalysisResult {
  const byId = new Map(assets.map((asset) => [asset.id, asset]));
  const rows: HoldingAnalysis[] = holdings.flatMap((holding) => {
    const asset = byId.get(holding.assetId);
    if (!asset) return [];
    const hasPrice = asset.price > 0 && Number.isFinite(asset.price);
    const cost = holding.quantity * holding.buyPrice;
    const currentValue = hasPrice ? holding.quantity * asset.price : 0;
    return [{
      id: holding.id,
      hasPrice,
      assetId: holding.assetId,
      symbol: asset.symbol,
      name: asset.name,
      category: asset.category,
      color: asset.color,
      quantity: holding.quantity,
      buyPrice: holding.buyPrice,
      price: asset.price,
      change24h: asset.change24h,
      changeKnown: asset.changeKnown,
      cost,
      currentValue,
      profit: hasPrice ? currentValue - cost : 0,
      profitPercent: hasPrice && cost > 0 ? ((currentValue - cost) / cost) * 100 : 0,
    }];
  });

  const totalValue = rows.reduce((sum, row) => sum + row.currentValue, 0);
  const totalCost = rows.reduce((sum, row) => sum + (row.hasPrice ? row.cost : 0), 0);
  const totalCostAll = rows.reduce((sum, row) => sum + row.cost, 0);
  const missingPrices = rows.filter(row => !row.hasPrice).map(row => row.symbol);
  const pricedPositions = rows.filter(row => row.hasPrice).length;
  const changeCoverage = rows.filter(row => row.hasPrice && row.changeKnown).length;
  const totalProfit = totalValue - totalCost;
  const previousDayValue = rows.reduce((sum, row) => sum + (row.hasPrice && row.changeKnown && row.change24h > -99.99 ? row.currentValue / (1 + row.change24h / 100) : 0), 0);
  const currentDayValue = rows.reduce((sum, row) => sum + (row.hasPrice && row.changeKnown ? row.currentValue : 0), 0);
  const dayChange = currentDayValue - previousDayValue;

  // Do not fabricate a portfolio performance series from seed data.
  // Historical portfolio performance requires transaction dates and aligned market history.
  const history: { date: string; value: number }[] = [];

  return {
    totalValue,
    totalCost,
    totalCostAll,
    missingPrices,
    pricedPositions,
    changeCoverage,
    isPartial: missingPrices.length > 0,
    totalProfit,
    totalProfitPercent: totalCost > 0 ? (totalProfit / totalCost) * 100 : 0,
    dayChange,
    dayChangePercent: previousDayValue > 0 ? (dayChange / previousDayValue) * 100 : 0,
    activeAssets: rows.length,
    holdings: rows.sort((a, b) => b.currentValue - a.currentValue),
    allocation: categories.map(({ category, color }) => {
      const value = rows.filter((row) => row.category === category).reduce((sum, row) => sum + row.currentValue, 0);
      return { category, color, value, percent: totalValue > 0 ? (value / totalValue) * 100 : 0 };
    }).filter((item) => item.value > 0),
    history,
  };
}

export function validateHoldings(value: unknown): value is Holding[] {
  if (!Array.isArray(value) || value.length > 100) return false;
  const ids = new Set<string>();
  return value.every((item) => {
    if (typeof item !== "object" || item === null) return false;
    const row = item as Partial<Holding>;
    if (typeof row.id !== "string" || row.id.length > 100 || !row.id || ids.has(row.id)) return false;
    ids.add(row.id);
    return typeof row.assetId === "string" && row.assetId.length <= 50 &&
      typeof row.quantity === "number" && Number.isFinite(row.quantity) && row.quantity > 0 && row.quantity <= 1e9 &&
      typeof row.buyPrice === "number" && Number.isFinite(row.buyPrice) && row.buyPrice > 0 && row.buyPrice <= 1e12;
  });
}
