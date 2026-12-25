export type AssetCategory = "Hisse" | "Kripto" | "Emtia";

export interface MarketAsset {
  id: string;
  symbol: string;
  name: string;
  category: AssetCategory;
  price: number;
  change24h: number;
  changeKnown: boolean;
  color: string;
  history: number[];
}

export interface Holding {
  id: string;
  assetId: string;
  quantity: number;
  buyPrice: number;
}

export interface HoldingAnalysis {
  id: string;
  assetId: string;
  symbol: string;
  name: string;
  category: AssetCategory;
  color: string;
  quantity: number;
  buyPrice: number;
  price: number;
  change24h: number;
  changeKnown: boolean;
  currentValue: number;
  cost: number;
  profit: number;
  profitPercent: number;
  hasPrice: boolean;
}

export interface Allocation {
  category: AssetCategory;
  value: number;
  percent: number;
  color: string;
}

export interface HistoryPoint {
  date: string;
  value: number;
}

export interface AnalysisResult {
  totalValue: number;
  totalCost: number;
  totalCostAll: number;
  missingPrices: string[];
  pricedPositions: number;
  changeCoverage: number;
  isPartial: boolean;
  totalProfit: number;
  totalProfitPercent: number;
  dayChange: number;
  dayChangePercent: number;
  activeAssets: number;
  holdings: HoldingAnalysis[];
  allocation: Allocation[];
  history: HistoryPoint[];
}
