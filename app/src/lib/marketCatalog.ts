import { InvestmentAssetClass, InvestmentEnvelope } from "./types";

export interface CatalogAsset {
  symbol: string;
  name: string;
  isin?: string;
  assetClass: InvestmentAssetClass;
  defaultEnvelope: InvestmentEnvelope;
  exchange: string;
  currency: string;
  peaEligible?: boolean;
  keywords: string[];
}

export const FRENCH_MARKET_CATALOG: CatalogAsset[] = [
  {
    symbol: "4GLD.DE",
    name: "Xetra-Gold Or Physique (1g EUR)",
    isin: "DE000A0S9GB0",
    assetClass: "Or & Matières",
    defaultEnvelope: "Or & Matières",
    exchange: "XETRA",
    currency: "EUR",
    keywords: ["or", "gold", "or physique", "xetra", "lingot", "once", "matiere", "metaux"],
  },
  {
    symbol: "GC=F",
    name: "Or Spot COMEX (Once Troy)",
    assetClass: "Or & Matières",
    defaultEnvelope: "Or & Matières",
    exchange: "COMEX",
    currency: "USD",
    keywords: ["or", "gold", "spot", "once", "comex", "cours or", "metaux"],
  },
  {
    symbol: "SI=F",
    name: "Argent Spot COMEX (Once Troy)",
    assetClass: "Or & Matières",
    defaultEnvelope: "Or & Matières",
    exchange: "COMEX",
    currency: "USD",
    keywords: ["argent", "silver", "once", "metaux", "metal"],
  },
  {
    symbol: "WPEA.PA",
    name: "iShares MSCI World Swap PEA ETF",
    isin: "IE0002XZSHO1",
    assetClass: "ETF",
    defaultEnvelope: "PEA",
    exchange: "Euronext Paris",
    currency: "EUR",
    peaEligible: true,
    keywords: ["msci", "world", "pea", "ishares", "blackrock", "wpea", "etf", "monde"],
  },
  {
    symbol: "DCAM.PA",
    name: "Amundi PEA Monde MSCI World ETF",
    isin: "FR001400U5Q4",
    assetClass: "ETF",
    defaultEnvelope: "PEA",
    exchange: "Euronext Paris",
    currency: "EUR",
    peaEligible: true,
    keywords: ["msci", "world", "pea", "amundi", "dcam", "etf", "monde"],
  },
  {
    symbol: "CW8.PA",
    name: "Amundi MSCI World UCITS ETF (CW8)",
    isin: "LU1681043599",
    assetClass: "ETF",
    defaultEnvelope: "PEA",
    exchange: "Euronext Paris",
    currency: "EUR",
    peaEligible: true,
    keywords: ["msci", "world", "pea", "amundi", "cw8", "etf", "monde"],
  },
  {
    symbol: "ESE.PA",
    name: "BNP Paribas Easy S&P 500 PEA ETF",
    isin: "FR0011550185",
    assetClass: "ETF",
    defaultEnvelope: "PEA",
    exchange: "Euronext Paris",
    currency: "EUR",
    peaEligible: true,
    keywords: ["sp500", "s&p 500", "sp 500", "usa", "pea", "bnp", "ese", "etf"],
  },
  {
    symbol: "PSP5.PA",
    name: "Amundi PEA S&P 500 UCITS ETF",
    isin: "FR0011871128",
    assetClass: "ETF",
    defaultEnvelope: "PEA",
    exchange: "Euronext Paris",
    currency: "EUR",
    peaEligible: true,
    keywords: ["sp500", "s&p 500", "sp 500", "usa", "pea", "amundi", "psp5", "etf"],
  },
  {
    symbol: "PUST.PA",
    name: "Amundi PEA Nasdaq-100 UCITS ETF",
    isin: "FR0011871110",
    assetClass: "ETF",
    defaultEnvelope: "PEA",
    exchange: "Euronext Paris",
    currency: "EUR",
    peaEligible: true,
    keywords: ["nasdaq", "nasdaq 100", "tech", "usa", "pea", "amundi", "pust", "etf"],
  },
  {
    symbol: "PAEEM.PA",
    name: "Amundi PEA MSCI Emerging Markets ETF",
    isin: "FR0013412020",
    assetClass: "ETF",
    defaultEnvelope: "PEA",
    exchange: "Euronext Paris",
    currency: "EUR",
    peaEligible: true,
    keywords: ["emergent", "emerging", "asie", "chine", "inde", "pea", "amundi", "paeem", "etf"],
  },
  {
    symbol: "CAC.PA",
    name: "Amundi CAC 40 UCITS ETF",
    isin: "FR0007052782",
    assetClass: "ETF",
    defaultEnvelope: "PEA",
    exchange: "Euronext Paris",
    currency: "EUR",
    peaEligible: true,
    keywords: ["cac", "cac 40", "france", "pea", "amundi", "etf"],
  },
  {
    symbol: "AI.PA",
    name: "Air Liquide",
    isin: "FR0000120073",
    assetClass: "Action",
    defaultEnvelope: "PEA",
    exchange: "Euronext Paris",
    currency: "EUR",
    peaEligible: true,
    keywords: ["air liquide", "pea", "france", "cac 40", "gaz", "hydrogene", "action"],
  },
  {
    symbol: "MC.PA",
    name: "LVMH Moët Hennessy Louis Vuitton",
    isin: "FR0000121014",
    assetClass: "Action",
    defaultEnvelope: "PEA",
    exchange: "Euronext Paris",
    currency: "EUR",
    peaEligible: true,
    keywords: ["lvmh", "luxe", "pea", "france", "cac 40", "action"],
  },
  {
    symbol: "TTE.PA",
    name: "TotalEnergies SE",
    isin: "FR0000120271",
    assetClass: "Action",
    defaultEnvelope: "PEA",
    exchange: "Euronext Paris",
    currency: "EUR",
    peaEligible: true,
    keywords: ["total", "totalenergies", "energie", "petrole", "dividende", "pea", "france", "action"],
  },
  {
    symbol: "SAN.PA",
    name: "Sanofi",
    isin: "FR0000120578",
    assetClass: "Action",
    defaultEnvelope: "PEA",
    exchange: "Euronext Paris",
    currency: "EUR",
    peaEligible: true,
    keywords: ["sanofi", "sante", "pharma", "pea", "france", "action"],
  },
  {
    symbol: "SU.PA",
    name: "Schneider Electric",
    isin: "FR0000121972",
    assetClass: "Action",
    defaultEnvelope: "PEA",
    exchange: "Euronext Paris",
    currency: "EUR",
    peaEligible: true,
    keywords: ["schneider", "electric", "industrie", "pea", "france", "action"],
  },
  {
    symbol: "AAPL",
    name: "Apple Inc.",
    isin: "US0378331005",
    assetClass: "Action",
    defaultEnvelope: "CTO",
    exchange: "NASDAQ",
    currency: "USD",
    keywords: ["apple", "iphone", "tech", "us", "cto", "nasdaq", "action"],
  },
  {
    symbol: "NVDA",
    name: "NVIDIA Corporation",
    isin: "US67066G1040",
    assetClass: "Action",
    defaultEnvelope: "CTO",
    exchange: "NASDAQ",
    currency: "USD",
    keywords: ["nvidia", "ia", "ai", "gpu", "semiconducteurs", "tech", "us", "cto", "action"],
  },
  {
    symbol: "MSFT",
    name: "Microsoft Corporation",
    isin: "US5949181045",
    assetClass: "Action",
    defaultEnvelope: "CTO",
    exchange: "NASDAQ",
    currency: "USD",
    keywords: ["microsoft", "azure", "cloud", "tech", "us", "cto", "action"],
  },
  {
    symbol: "AMZN",
    name: "Amazon.com Inc.",
    isin: "US0231351067",
    assetClass: "Action",
    defaultEnvelope: "CTO",
    exchange: "NASDAQ",
    currency: "USD",
    keywords: ["amazon", "aws", "cloud", "tech", "us", "cto", "action"],
  },
  {
    symbol: "BTC-EUR",
    name: "Bitcoin (EUR)",
    assetClass: "Crypto",
    defaultEnvelope: "Crypto",
    exchange: "Crypto",
    currency: "EUR",
    keywords: ["bitcoin", "btc", "crypto", "cryptomonnaie"],
  },
  {
    symbol: "ETH-EUR",
    name: "Ethereum (EUR)",
    assetClass: "Crypto",
    defaultEnvelope: "Crypto",
    exchange: "Crypto",
    currency: "EUR",
    keywords: ["ethereum", "eth", "crypto", "cryptomonnaie"],
  },
];

export interface QuickAddPreset {
  label: string;
  symbol: string;
  suggestedAmountEur: number;
}

export const QUICK_ADD_PRESETS: QuickAddPreset[] = [
  { label: "Or physique (100 €)", symbol: "4GLD.DE", suggestedAmountEur: 100 },
  { label: "MSCI World PEA", symbol: "WPEA.PA", suggestedAmountEur: 200 },
  { label: "S&P 500 PEA", symbol: "ESE.PA", suggestedAmountEur: 150 },
  { label: "Air Liquide", symbol: "AI.PA", suggestedAmountEur: 170 },
];

export type PortfolioBenchmarkId = "NONE" | "CW8.PA" | "ESE.PA" | "LIVRET_A";

export interface BenchmarkOption {
  id: PortfolioBenchmarkId;
  label: string;
  shortLabel: string;
  annualYieldRate?: number;
}

export const PORTFOLIO_BENCHMARKS: BenchmarkOption[] = [
  { id: "NONE", label: "Aucun indice", shortLabel: "Aucun" },
  { id: "CW8.PA", label: "MSCI World (CW8)", shortLabel: "MSCI World" },
  { id: "ESE.PA", label: "S&P 500 (ESE)", shortLabel: "S&P 500" },
  { id: "LIVRET_A", label: "Livret A (2,4%/an)", shortLabel: "Livret A", annualYieldRate: 0.024 },
];

export const ASSET_CLASS_COLORS: Record<InvestmentAssetClass, string> = {
  ETF: "#6366f1",
  Action: "#10b981",
  "Or & Matières": "#f59e0b",
  Crypto: "#8b5cf6",
  Autre: "#64748b",
};

export const ENVELOPE_COLORS: Record<InvestmentEnvelope, string> = {
  PEA: "#10b981",
  CTO: "#6366f1",
  "Assurance Vie": "#0ea5e9",
  "Or & Matières": "#f59e0b",
  Crypto: "#8b5cf6",
  Autre: "#64748b",
};

function normalizeSearchToken(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " ")
    .replace(/[^a-z0-9.=-]+/g, " ")
    .trim();
}

export function findCatalogAssetBySymbol(symbol: string): CatalogAsset | undefined {
  const target = symbol.trim().toUpperCase();
  return FRENCH_MARKET_CATALOG.find((item) => item.symbol.toUpperCase() === target);
}

export function searchCatalogAssets(query: string): CatalogAsset[] {
  const normalized = normalizeSearchToken(query);
  if (!normalized) {
    return FRENCH_MARKET_CATALOG.slice(0, 8);
  }
  const tokens = normalized.split(/\s+/).filter(Boolean);

  const scored: Array<{ item: CatalogAsset; score: number }> = [];

  for (const item of FRENCH_MARKET_CATALOG) {
    const symNorm = normalizeSearchToken(item.symbol);
    const isinNorm = item.isin ? normalizeSearchToken(item.isin) : "";
    const nameNorm = normalizeSearchToken(item.name);
    const keywordsNorm = item.keywords.map(normalizeSearchToken);
    const haystack = [symNorm, isinNorm, nameNorm, ...keywordsNorm].join(" ");

    const allTokensMatch = tokens.every((tok) => haystack.includes(tok));
    if (!allTokensMatch) continue;

    let score = 10;
    if (symNorm === normalized || isinNorm === normalized) {
      score = 100;
    } else if (symNorm.startsWith(normalized) || isinNorm.startsWith(normalized)) {
      score = 80;
    } else if (keywordsNorm.some((kw) => kw === normalized)) {
      score = 70;
    } else if (nameNorm.startsWith(normalized)) {
      score = 60;
    }
    scored.push({ item, score });
  }

  return scored.sort((a, b) => b.score - a.score).map((entry) => entry.item);
}
