import {
  MarketHistoryPoint,
  MarketQuote,
  PortfolioRange,
} from "./investmentCalculations";
import {
  CatalogAsset,
  findCatalogAssetBySymbol,
  searchCatalogAssets,
} from "./marketCatalog";
import { InvestmentAssetClass, InvestmentEnvelope } from "./types";

export interface MarketSearchResult {
  symbol: string;
  name: string;
  isin?: string;
  exchange: string;
  currency: string;
  assetClass: InvestmentAssetClass;
  defaultEnvelope: InvestmentEnvelope;
  peaEligible?: boolean;
  source: "catalog" | "yahoo";
}

export interface PriceAtDateResult {
  symbol: string;
  name: string;
  requestedDate: string;
  resolvedDate: string;
  priceEur: number;
  nativePrice: number;
  nativeCurrency: string;
  fxRateToEur: number;
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const YAHOO_HOSTS = ["https://query1.finance.yahoo.com", "https://query2.finance.yahoo.com"];
const YAHOO_HEADERS: Record<string, string> = {
  "User-Agent": "Mozilla/5.0",
  Accept: "application/json",
};

const cacheStore = new Map<string, CacheEntry<unknown>>();

function getCached<T>(key: string): T | null {
  const entry = cacheStore.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cacheStore.delete(key);
    return null;
  }
  return entry.value as T;
}

function setCached<T>(key: string, value: T, ttlMs: number): void {
  if (cacheStore.size > 500) {
    const firstKey = cacheStore.keys().next().value;
    if (firstKey) cacheStore.delete(firstKey);
  }
  cacheStore.set(key, { value, expiresAt: Date.now() + ttlMs });
}

async function fetchYahooJson<T>(pathAndQuery: string): Promise<T | null> {
  let lastError: unknown = null;
  for (const host of YAHOO_HOSTS) {
    try {
      const res = await fetch(`${host}${pathAndQuery}`, {
        headers: YAHOO_HEADERS,
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) {
        lastError = new Error(`Yahoo HTTP ${res.status}`);
        continue;
      }
      return (await res.json()) as T;
    } catch (err) {
      lastError = err;
    }
  }
  if (lastError) {
    console.warn("[Krona Market] Échec requête Yahoo:", pathAndQuery, lastError);
  }
  return null;
}

interface YahooChartResponse {
  chart?: {
    result?: Array<{
      meta?: {
        symbol?: string;
        shortName?: string;
        longName?: string;
        currency?: string;
        regularMarketPrice?: number;
        chartPreviousClose?: number;
        previousClose?: number;
        marketState?: string;
        currentTradingPeriod?: { regular?: { start?: number; end?: number } };
        tradingPeriods?: Array<Array<{ start?: number; end?: number }>> | { regular?: Array<Array<{ start?: number; end?: number }>> };
      };
      timestamp?: number[];
      indicators?: {
        quote?: Array<{
          close?: Array<number | null>;
        }>;
      };
    }>;
    error?: unknown;
  };
}

function parseNativeCurrency(rawCurrency?: string): {
  isoCurrency: string;
  subunitScale: number;
} {
  if (!rawCurrency) return { isoCurrency: "EUR", subunitScale: 1 };
  if (rawCurrency === "GBp" || rawCurrency === "GBX") {
    return { isoCurrency: "GBP", subunitScale: 0.01 };
  }
  if (rawCurrency === "ZAc") {
    return { isoCurrency: "ZAR", subunitScale: 0.01 };
  }
  if (rawCurrency === "ILA") {
    return { isoCurrency: "ILS", subunitScale: 0.01 };
  }
  return { isoCurrency: rawCurrency.toUpperCase(), subunitScale: 1 };
}

async function getFxRateToEur(isoCurrency: string): Promise<{
  rate: number;
  dailyMap: Map<string, number>;
}> {
  const upper = isoCurrency.toUpperCase();
  if (upper === "EUR") {
    return { rate: 1, dailyMap: new Map() };
  }

  const cacheKey = `fx:${upper}`;
  const cached = getCached<{ rate: number; dailyMap: Map<string, number> }>(cacheKey);
  if (cached) return cached;

  const pairSymbol = encodeURIComponent(`EUR${upper}=X`);
  const data = await fetchYahooJson<YahooChartResponse>(
    `/v8/finance/chart/${pairSymbol}?range=1y&interval=1d`
  );
  const result = data?.chart?.result?.[0];
  const metaRate = result?.meta?.regularMarketPrice;
  const timestamps = result?.timestamp || [];
  const closes = result?.indicators?.quote?.[0]?.close || [];

  const dailyMap = new Map<string, number>();
  let latestClose = 0;
  for (let i = 0; i < timestamps.length; i++) {
    const c = closes[i];
    if (typeof c === "number" && Number.isFinite(c) && c > 0) {
      const dateStr = new Date(timestamps[i] * 1000).toISOString().slice(0, 10);
      dailyMap.set(dateStr, c);
      latestClose = c;
    }
  }

  let rate =
    typeof metaRate === "number" && Number.isFinite(metaRate) && metaRate > 0
      ? metaRate
      : latestClose > 0
        ? latestClose
        : 0;
  let resolved = rate > 0;

  if (!resolved) {
    try {
      const frankRes = await fetch(
        `https://api.frankfurter.dev/v1/latest?base=EUR&symbols=${encodeURIComponent(upper)}`,
        { cache: "no-store", signal: AbortSignal.timeout(5000) }
      );
      if (frankRes.ok) {
        const frankJson = (await frankRes.json()) as { rates?: Record<string, number> };
        const frankRate = frankJson?.rates?.[upper];
        if (typeof frankRate === "number" && Number.isFinite(frankRate) && frankRate > 0) {
          rate = frankRate;
          resolved = true;
        }
      }
    } catch {
      // Repli silencieux sur taux neutre si Frankfurter est indisponible
    }
  }

  if (!resolved) {
    rate = 1;
  }

  const output = { rate, dailyMap };
  setCached(cacheKey, output, resolved ? 120_000 : 15_000);
  return output;
}

function getYahooRangeParams(
  range: PortfolioRange,
  needsMaxWeekly = false
): { yahooRange: string; yahooInterval: string; ttlMs: number } {
  switch (range) {
    case "1d":
      return { yahooRange: "1d", yahooInterval: "5m", ttlMs: 45_000 };
    case "5d":
      return { yahooRange: "5d", yahooInterval: "30m", ttlMs: 60_000 };
    case "1mo":
      return { yahooRange: "1mo", yahooInterval: "1d", ttlMs: 180_000 };
    case "6mo":
      return { yahooRange: "6mo", yahooInterval: "1d", ttlMs: 300_000 };
    case "1y":
      return { yahooRange: "1y", yahooInterval: "1d", ttlMs: 300_000 };
    case "max":
      return needsMaxWeekly
        ? { yahooRange: "max", yahooInterval: "1wk", ttlMs: 300_000 }
        : { yahooRange: "5y", yahooInterval: "1d", ttlMs: 300_000 };
  }
}

type YahooChartMeta = NonNullable<NonNullable<NonNullable<YahooChartResponse["chart"]>["result"]>[number]["meta"]>;

/**
 * Horaires de la séance renvoyée par une requête 1 jour (ms) : la dernière période de
 * cotation de la réponse, sinon la période courante. Sert à placer la courbe du jour sur
 * toute la séance au lieu de l'étirer jusqu'à droite.
 */
function resolveTradingSession(
  meta: YahooChartMeta,
  history: MarketHistoryPoint[]
): { start: number; end: number } | null {
  const raw = meta.tradingPeriods;
  const periods = Array.isArray(raw) ? raw : raw?.regular;
  const flat = (periods ?? []).flat().filter(
    (p): p is { start: number; end: number } =>
      typeof p?.start === "number" && typeof p?.end === "number" && p.end > p.start
  );
  const lastTs = history.length > 0 ? history[history.length - 1].timestamp / 1000 : null;
  const matching =
    lastTs !== null ? flat.find((p) => p.start <= lastTs && lastTs <= p.end + 60) : undefined;
  const pick = matching ?? flat[flat.length - 1] ?? meta.currentTradingPeriod?.regular;
  if (!pick || typeof pick.start !== "number" || typeof pick.end !== "number" || pick.end <= pick.start) {
    return null;
  }
  return { start: pick.start * 1000, end: pick.end * 1000 };
}

export async function fetchAssetChartInEur(
  rawSymbol: string,
  range: PortfolioRange,
  needsMaxWeekly = false
): Promise<{
  quote: MarketQuote | null;
  history: MarketHistoryPoint[];
}> {
  const symbol = rawSymbol.trim().toUpperCase();
  if (!symbol) return { quote: null, history: [] };

  const { yahooRange, yahooInterval, ttlMs } = getYahooRangeParams(range, needsMaxWeekly);
  const cacheKey = `chart:${symbol}:${yahooRange}:${yahooInterval}`;
  const cached = getCached<{ quote: MarketQuote | null; history: MarketHistoryPoint[] }>(
    cacheKey
  );
  if (cached) return cached;

  const encoded = encodeURIComponent(symbol);
  const data = await fetchYahooJson<YahooChartResponse>(
    `/v8/finance/chart/${encoded}?range=${yahooRange}&interval=${yahooInterval}&includePrePost=false`
  );

  const result = data?.chart?.result?.[0];
  if (!result || !result.meta) {
    return { quote: null, history: [] };
  }

  const meta = result.meta;
  const catalogMatch = findCatalogAssetBySymbol(symbol);
  const { isoCurrency, subunitScale } = parseNativeCurrency(meta.currency);
  const fx = await getFxRateToEur(isoCurrency);

  const rawNativePrice =
    typeof meta.regularMarketPrice === "number" && Number.isFinite(meta.regularMarketPrice)
      ? meta.regularMarketPrice
      : 0;
  const nativePrevClose =
    typeof meta.previousClose === "number" && Number.isFinite(meta.previousClose)
      ? meta.previousClose
      : typeof meta.chartPreviousClose === "number" && Number.isFinite(meta.chartPreviousClose)
        ? meta.chartPreviousClose
        : rawNativePrice;

  const toEur = (nativeVal: number, fxRate: number) =>
    fxRate > 0 ? (nativeVal * subunitScale) / fxRate : 0;

  const timestamps = result.timestamp || [];
  const closes = result.indicators?.quote?.[0]?.close || [];
  const history: MarketHistoryPoint[] = [];

  for (let i = 0; i < timestamps.length; i++) {
    const closeVal = closes[i];
    if (typeof closeVal !== "number" || !Number.isFinite(closeVal) || closeVal <= 0) continue;
    const ms = timestamps[i] * 1000;
    const dateStr = new Date(ms).toISOString().slice(0, 10);
    const historicalFx = fx.dailyMap.get(dateStr) || fx.rate;
    history.push({
      timestamp: ms,
      date: dateStr,
      closeEur: toEur(closeVal, historicalFx),
    });
  }

  const resolvedNativePrice =
    rawNativePrice > 0
      ? rawNativePrice
      : history.length > 0
        ? (closes.filter((v): v is number => typeof v === "number" && v > 0).pop() ?? 0)
        : 0;

  // Pour la variation journalière exacte sur 1d vs plage longue : si range !== 1d, chartPreviousClose correspond au début du range.
  const priceEur = toEur(resolvedNativePrice, fx.rate);
  let previousCloseEur = toEur(nativePrevClose, fx.rate);

  if (range !== "1d" && !(typeof meta.previousClose === "number" && meta.previousClose > 0)) {
    const lastBarDate = history.length > 0 ? history[history.length - 1].date : null;
    const prevDayBar =
      yahooInterval !== "1wk" && lastBarDate
        ? [...history].reverse().find((pt) => pt.date < lastBarDate && pt.closeEur > 0)
        : undefined;

    if (prevDayBar) {
      previousCloseEur = prevDayBar.closeEur;
    } else {
      const intraday = await fetchAssetDailyPreviousCloseEur(symbol);
      if (intraday && intraday > 0) {
        previousCloseEur = intraday;
      }
    }
  }

  const dayChangeEur = previousCloseEur > 0 ? priceEur - previousCloseEur : 0;
  const dayChangePct = previousCloseEur > 0 ? (dayChangeEur / previousCloseEur) * 100 : 0;

  const session = range === "1d" ? resolveTradingSession(meta, history) : null;

  const quote: MarketQuote = {
    symbol,
    name: catalogMatch?.name || meta.shortName || meta.longName || symbol,
    priceEur,
    previousCloseEur,
    dayChangeEur,
    dayChangePct,
    nativePrice: resolvedNativePrice * subunitScale,
    nativeCurrency: isoCurrency,
    fxRateToEur: fx.rate,
    marketState: meta.marketState,
    updatedAt: new Date().toISOString(),
    ...(session ? { sessionStart: session.start, sessionEnd: session.end } : {}),
  };

  const payload = { quote, history };
  setCached(cacheKey, payload, ttlMs);
  return payload;
}

async function fetchAssetDailyPreviousCloseEur(symbol: string): Promise<number | null> {
  const cacheKey = `prevclose:${symbol}`;
  const cached = getCached<number>(cacheKey);
  if (cached !== null) return cached;

  const encoded = encodeURIComponent(symbol);
  const data = await fetchYahooJson<YahooChartResponse>(
    `/v8/finance/chart/${encoded}?range=5d&interval=1d`
  );
  const result = data?.chart?.result?.[0];
  const meta = result?.meta;
  if (!result || !meta) return null;

  const { isoCurrency, subunitScale } = parseNativeCurrency(meta.currency);
  const fx = await getFxRateToEur(isoCurrency);

  const closes = (result.indicators?.quote?.[0]?.close || []).filter(
    (v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0
  );
  const prevNative =
    typeof meta.previousClose === "number" && meta.previousClose > 0
      ? meta.previousClose
      : closes.length >= 2
        ? closes[closes.length - 2]
        : meta.chartPreviousClose || 0;

  if (!prevNative || prevNative <= 0) return null;
  const prevEur = fx.rate > 0 ? (prevNative * subunitScale) / fx.rate : 0;
  if (prevEur > 0) setCached(cacheKey, prevEur, 90_000);
  return prevEur;
}

export async function fetchPriceAtDateInEur(
  rawSymbol: string,
  requestedDate: string
): Promise<PriceAtDateResult | null> {
  const symbol = rawSymbol.trim().toUpperCase();
  if (!symbol || !/^\d{4}-\d{2}-\d{2}$/.test(requestedDate)) return null;

  const cacheKey = `priceAt:${symbol}:${requestedDate}`;
  const cached = getCached<PriceAtDateResult>(cacheKey);
  if (cached) return cached;

  const targetSec = Math.floor(Date.parse(`${requestedDate}T23:59:59Z`) / 1000);
  const period1 = targetSec - 10 * 86400;
  const period2 = Math.min(Math.floor(Date.now() / 1000) + 86400, targetSec + 5 * 86400);

  const encoded = encodeURIComponent(symbol);
  const data = await fetchYahooJson<YahooChartResponse>(
    `/v8/finance/chart/${encoded}?period1=${period1}&period2=${period2}&interval=1d`
  );

  const result = data?.chart?.result?.[0];
  const meta = result?.meta;
  if (!result || !meta) return null;

  const { isoCurrency, subunitScale } = parseNativeCurrency(meta.currency);
  const fx = await getFxRateToEur(isoCurrency);

  const timestamps = result.timestamp || [];
  const closes = result.indicators?.quote?.[0]?.close || [];

  const bars: Array<{ date: string; close: number }> = [];
  for (let i = 0; i < timestamps.length; i++) {
    const c = closes[i];
    if (typeof c === "number" && Number.isFinite(c) && c > 0) {
      bars.push({
        date: new Date(timestamps[i] * 1000).toISOString().slice(0, 10),
        close: c,
      });
    }
  }

  // Chercher la clôture la plus récente <= requestedDate
  let chosen = bars.filter((b) => b.date <= requestedDate).pop();
  if (!chosen && bars.length > 0) {
    chosen = bars[0];
  }

  const catalogMatch = findCatalogAssetBySymbol(symbol);
  const nativeRaw = chosen?.close || meta.regularMarketPrice || 0;
  if (nativeRaw <= 0) return null;

  const resolvedDate = chosen?.date || requestedDate;
  const histFx = fx.dailyMap.get(resolvedDate) || fx.rate;
  const priceEur = histFx > 0 ? (nativeRaw * subunitScale) / histFx : 0;
  if (priceEur <= 0) return null;

  const output: PriceAtDateResult = {
    symbol,
    name: catalogMatch?.name || meta.shortName || meta.longName || symbol,
    requestedDate,
    resolvedDate,
    priceEur,
    nativePrice: nativeRaw * subunitScale,
    nativeCurrency: isoCurrency,
    fxRateToEur: histFx,
  };

  setCached(cacheKey, output, 300_000);
  return output;
}

interface YahooSearchResponse {
  quotes?: Array<{
    symbol?: string;
    shortname?: string;
    longname?: string;
    quoteType?: string;
    exchDisp?: string;
    exchange?: string;
    isYahooFinance?: boolean;
  }>;
}

function mapYahooQuoteType(quoteType?: string, symbol?: string): {
  assetClass: InvestmentAssetClass;
  defaultEnvelope: InvestmentEnvelope;
} {
  const qt = (quoteType || "").toUpperCase();
  const sym = (symbol || "").toUpperCase();
  if (qt === "CRYPTOCURRENCY") {
    return { assetClass: "Crypto", defaultEnvelope: "Crypto" };
  }
  if (qt === "FUTURE" || qt === "COMMODITY") {
    return { assetClass: "Or & Matières", defaultEnvelope: "Or & Matières" };
  }
  if (qt === "ETF") {
    return {
      assetClass: "ETF",
      defaultEnvelope: sym.endsWith(".PA") ? "PEA" : "CTO",
    };
  }
  if (qt === "EQUITY") {
    return {
      assetClass: "Action",
      defaultEnvelope: sym.endsWith(".PA") ? "PEA" : "CTO",
    };
  }
  return { assetClass: "Autre", defaultEnvelope: "CTO" };
}

function mapCatalogToSearchResult(item: CatalogAsset): MarketSearchResult {
  return {
    symbol: item.symbol,
    name: item.name,
    isin: item.isin,
    exchange: item.exchange,
    currency: item.currency,
    assetClass: item.assetClass,
    defaultEnvelope: item.defaultEnvelope,
    peaEligible: item.peaEligible,
    source: "catalog",
  };
}

export async function searchMarketAssets(rawQuery: string): Promise<MarketSearchResult[]> {
  const query = rawQuery.trim();
  const catalogMatches = searchCatalogAssets(query).map(mapCatalogToSearchResult);

  if (query.length < 2) {
    return catalogMatches;
  }

  const cacheKey = `search:${query.toLowerCase()}`;
  const cached = getCached<MarketSearchResult[]>(cacheKey);
  if (cached) return cached;

  const yahooRes = await fetchYahooJson<YahooSearchResponse>(
    `/v1/finance/search?q=${encodeURIComponent(query)}&quotesCount=8&newsCount=0&enableFuzzyQuery=true`
  );

  const bySymbol = new Map<string, MarketSearchResult>();
  for (const item of catalogMatches) {
    bySymbol.set(item.symbol.toUpperCase(), item);
  }

  for (const q of yahooRes?.quotes || []) {
    if (!q.symbol) continue;
    const upperSym = q.symbol.toUpperCase();
    if (bySymbol.has(upperSym)) continue;
    const supportedTypes = new Set(["EQUITY", "ETF", "CRYPTOCURRENCY", "FUTURE", "INDEX"]);
    if (q.quoteType && !supportedTypes.has(q.quoteType.toUpperCase())) continue;

    const mapped = mapYahooQuoteType(q.quoteType, upperSym);
    bySymbol.set(upperSym, {
      symbol: upperSym,
      name: q.shortname || q.longname || upperSym,
      exchange: q.exchDisp || q.exchange || "Bourse",
      currency: upperSym.endsWith(".PA") || upperSym.endsWith(".DE") || upperSym.endsWith("-EUR") ? "EUR" : "USD",
      assetClass: mapped.assetClass,
      defaultEnvelope: mapped.defaultEnvelope,
      peaEligible: upperSym.endsWith(".PA"),
      source: "yahoo",
    });
  }

  const merged = Array.from(bySymbol.values()).slice(0, 12);
  setCached(cacheKey, merged, 300_000);
  return merged;
}
