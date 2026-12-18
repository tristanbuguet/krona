import {
  ASSET_CLASS_COLORS,
  ENVELOPE_COLORS,
  PORTFOLIO_BENCHMARKS,
  PortfolioBenchmarkId,
} from "./marketCatalog";
import {
  DEFAULT_PEA_DEPOSIT_CAP,
  InvestmentAssetClass,
  InvestmentEnvelope,
  InvestmentOrder,
  InvestmentsData,
} from "./types";

export type PortfolioRange = "1d" | "5d" | "1mo" | "6mo" | "1y" | "max";

export interface MarketHistoryPoint {
  timestamp: number;
  date: string; // YYYY-MM-DD
  closeEur: number;
}

export interface MarketQuote {
  symbol: string;
  name: string;
  priceEur: number;
  previousCloseEur: number;
  dayChangeEur: number;
  dayChangePct: number;
  nativePrice: number;
  nativeCurrency: string;
  fxRateToEur: number;
  marketState?: string;
  updatedAt: string;
  /** Début et fin de la séance (ms), renseignés pour les requêtes 1 jour. */
  sessionStart?: number;
  sessionEnd?: number;
}

export interface ComputedPosition {
  key: string; // `${symbol}::${envelope}`
  symbol: string;
  name: string;
  isin?: string;
  envelope: InvestmentEnvelope;
  assetClass: InvestmentAssetClass;
  quantity: number;
  pruEur: number;
  costBasisEur: number;
  currentPriceEur: number;
  hasLiveQuote: boolean;
  currentValueEur: number;
  dayChangeEur: number;
  dayChangePct: number;
  unrealizedPnlEur: number;
  unrealizedPnlPct: number;
  realizedPnlEur: number;
  dividendsEur: number;
  totalPnlEur: number;
  weightPct: number;
  orders: InvestmentOrder[];
}

export interface AllocationSlice {
  key: string;
  label: string;
  valueEur: number;
  sharePct: number;
  color: string;
}

export interface PeaSummary {
  depositsEur: number;
  depositCap: number;
  remainingCapEur: number;
  capUsagePct: number;
  currentValueEur: number;
  costBasisEur: number;
  unrealizedPnlEur: number;
  openedAt: string | null;
  fiveYearMaturityDate: string | null;
  isTaxExempt: boolean;
  daysUntilTaxExempt: number | null;
  progressToFiveYearsPct: number;
}

export interface PortfolioSummary {
  totalValueEur: number;
  totalCostBasisEur: number;
  totalGrossBuysEur: number;
  totalSellsProceedsEur: number;
  totalDividendsEur: number;
  totalRealizedPnlEur: number;
  totalUnrealizedPnlEur: number;
  totalPnlEur: number;
  totalReturnPct: number;
  dayChangeEur: number;
  dayChangePct: number;
  positions: ComputedPosition[];
  closedPositions: ComputedPosition[];
  allocationByClass: AllocationSlice[];
  allocationByEnvelope: AllocationSlice[];
  pea: PeaSummary;
  activeSymbols: string[];
}

export interface PortfolioHistoryPoint {
  timestamp: number;
  date: string;
  label: string;
  valueEur: number;
  investedEur: number;
  pnlEur: number;
  pnlPct: number;
  benchmarkEur?: number;
}

const QTY_EPSILON = 1e-8;

function compareOrdersChronological(a: InvestmentOrder, b: InvestmentOrder): number {
  if (a.date !== b.date) return a.date.localeCompare(b.date);
  const typeRank = (t: InvestmentOrder["type"]) => (t === "buy" ? 0 : t === "dividend" ? 1 : 2);
  const rankDiff = typeRank(a.type) - typeRank(b.type);
  if (rankDiff !== 0) return rankDiff;
  return a.id.localeCompare(b.id);
}

function addYearsIso(dateStr: string, years: number): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const [y, m, d] = dateStr.split("-").map(Number);
  const targetYear = y + years;
  const maxDayInMonth = new Date(Date.UTC(targetYear, m, 0)).getUTCDate();
  const safeDay = Math.min(d, maxDayInMonth);
  const mm = String(m).padStart(2, "0");
  const dd = String(safeDay).padStart(2, "0");
  return `${targetYear}-${mm}-${dd}`;
}

function diffDaysUtc(fromIso: string, toIso: string): number {
  const fromMs = Date.parse(`${fromIso}T00:00:00Z`);
  const toMs = Date.parse(`${toIso}T00:00:00Z`);
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs)) return 0;
  return Math.round((toMs - fromMs) / 86400000);
}

export function computePortfolioSummary(
  data: InvestmentsData,
  quotes: Record<string, MarketQuote> = {},
  referenceDate: Date = new Date()
): PortfolioSummary {
  const grouped = new Map<string, InvestmentOrder[]>();
  let totalGrossBuysEur = 0;
  let totalSellsProceedsEur = 0;
  let peaDepositsEur = 0;

  for (const rawOrder of data.orders) {
    const symbol = rawOrder.symbol.trim().toUpperCase();
    const order: InvestmentOrder = { ...rawOrder, symbol };
    const key = `${symbol}::${order.envelope}`;
    const bucket = grouped.get(key);
    if (bucket) {
      bucket.push(order);
    } else {
      grouped.set(key, [order]);
    }

    if (order.type === "buy") {
      const cost = order.quantity * order.unitPriceEur + (order.feesEur || 0);
      totalGrossBuysEur += cost;
      if (order.envelope === "PEA") {
        peaDepositsEur += cost;
      }
    } else if (order.type === "sell") {
      const proceeds = Math.max(0, order.quantity * order.unitPriceEur - (order.feesEur || 0));
      totalSellsProceedsEur += proceeds;
    }
  }

  const allComputed: ComputedPosition[] = [];

  for (const [key, groupOrders] of grouped.entries()) {
    const sorted = [...groupOrders].sort(compareOrdersChronological);
    const latestMeta = sorted[sorted.length - 1];
    let qty = 0;
    let costBasisEur = 0;
    let realizedPnlEur = 0;
    let dividendsEur = 0;
    let fallbackPrice = latestMeta.unitPriceEur;

    for (const order of sorted) {
      if (order.type === "buy") {
        const orderCost = order.quantity * order.unitPriceEur + (order.feesEur || 0);
        qty += order.quantity;
        costBasisEur += orderCost;
        fallbackPrice = order.unitPriceEur;
      } else if (order.type === "sell") {
        const sellQty = Math.min(order.quantity, qty);
        const pruBefore = qty > QTY_EPSILON ? costBasisEur / qty : 0;
        const costRemoved = sellQty * pruBefore;
        const proceeds = order.quantity * order.unitPriceEur - (order.feesEur || 0);
        realizedPnlEur += proceeds - costRemoved;
        qty -= sellQty;
        costBasisEur = Math.max(0, costBasisEur - costRemoved);
        if (qty <= QTY_EPSILON) {
          qty = 0;
          costBasisEur = 0;
        }
        if (order.unitPriceEur > 0) {
          fallbackPrice = order.unitPriceEur;
        }
      } else if (order.type === "dividend") {
        dividendsEur += Math.max(0, order.quantity * order.unitPriceEur - (order.feesEur || 0));
      }
    }

    const quote = quotes[latestMeta.symbol];
    const hasLiveQuote = Boolean(quote && Number.isFinite(quote.priceEur) && quote.priceEur > 0);
    const currentPriceEur = hasLiveQuote ? quote.priceEur : fallbackPrice;
    const pruEur = qty > QTY_EPSILON ? costBasisEur / qty : 0;
    const currentValueEur = qty > QTY_EPSILON ? qty * currentPriceEur : 0;
    const dayChangeEur = qty > QTY_EPSILON && hasLiveQuote ? qty * quote.dayChangeEur : 0;
    const dayChangePct = hasLiveQuote ? quote.dayChangePct : 0;
    const unrealizedPnlEur = currentValueEur - costBasisEur;
    const unrealizedPnlPct = costBasisEur > 0 ? (unrealizedPnlEur / costBasisEur) * 100 : 0;
    const totalPnlEur = unrealizedPnlEur + realizedPnlEur + dividendsEur;

    allComputed.push({
      key,
      symbol: latestMeta.symbol,
      name: quote?.name || latestMeta.name,
      isin: latestMeta.isin,
      envelope: latestMeta.envelope,
      assetClass: latestMeta.assetClass,
      quantity: qty,
      pruEur,
      costBasisEur,
      currentPriceEur,
      hasLiveQuote,
      currentValueEur,
      dayChangeEur,
      dayChangePct,
      unrealizedPnlEur,
      unrealizedPnlPct,
      realizedPnlEur,
      dividendsEur,
      totalPnlEur,
      weightPct: 0,
      orders: [...sorted].reverse(),
    });
  }

  const positions = allComputed
    .filter((p) => p.quantity > QTY_EPSILON)
    .sort((a, b) => b.currentValueEur - a.currentValueEur);

  const closedPositions = allComputed
    .filter((p) => p.quantity <= QTY_EPSILON)
    .sort((a, b) => Math.abs(b.totalPnlEur) - Math.abs(a.totalPnlEur));

  const totalValueEur = positions.reduce((sum, p) => sum + p.currentValueEur, 0);
  const totalCostBasisEur = positions.reduce((sum, p) => sum + p.costBasisEur, 0);
  const dayChangeEur = positions.reduce((sum, p) => sum + p.dayChangeEur, 0);

  for (const pos of positions) {
    pos.weightPct = totalValueEur > 0 ? (pos.currentValueEur / totalValueEur) * 100 : 0;
  }

  const totalRealizedPnlEur = allComputed.reduce((sum, p) => sum + p.realizedPnlEur, 0);
  const totalDividendsEur = allComputed.reduce((sum, p) => sum + p.dividendsEur, 0);
  const totalUnrealizedPnlEur = totalValueEur - totalCostBasisEur;
  const totalPnlEur = totalUnrealizedPnlEur + totalRealizedPnlEur + totalDividendsEur;

  const returnDenominator =
    totalCostBasisEur > 0 ? totalCostBasisEur : totalGrossBuysEur > 0 ? totalGrossBuysEur : 0;
  const totalReturnPct = returnDenominator > 0 ? (totalPnlEur / returnDenominator) * 100 : 0;

  const previousPortfolioValueEur = totalValueEur - dayChangeEur;
  const dayChangePct =
    previousPortfolioValueEur > 0 ? (dayChangeEur / previousPortfolioValueEur) * 100 : 0;

  // Allocations par classe d'actifs
  const classTotals = new Map<InvestmentAssetClass, number>();
  const envelopeTotals = new Map<InvestmentEnvelope, number>();

  for (const pos of positions) {
    classTotals.set(pos.assetClass, (classTotals.get(pos.assetClass) || 0) + pos.currentValueEur);
    envelopeTotals.set(pos.envelope, (envelopeTotals.get(pos.envelope) || 0) + pos.currentValueEur);
  }

  const allocationByClass: AllocationSlice[] = Array.from(classTotals.entries())
    .map(([cls, value]) => ({
      key: cls,
      label: cls,
      valueEur: value,
      sharePct: totalValueEur > 0 ? (value / totalValueEur) * 100 : 0,
      color: ASSET_CLASS_COLORS[cls] || ASSET_CLASS_COLORS.Autre,
    }))
    .sort((a, b) => b.valueEur - a.valueEur);

  const allocationByEnvelope: AllocationSlice[] = Array.from(envelopeTotals.entries())
    .map(([env, value]) => ({
      key: env,
      label: env,
      valueEur: value,
      sharePct: totalValueEur > 0 ? (value / totalValueEur) * 100 : 0,
      color: ENVELOPE_COLORS[env] || ENVELOPE_COLORS.Autre,
    }))
    .sort((a, b) => b.valueEur - a.valueEur);

  // Suivi fiscal et plafond PEA
  const peaPositions = positions.filter((p) => p.envelope === "PEA");
  const peaCurrentValueEur = peaPositions.reduce((sum, p) => sum + p.currentValueEur, 0);
  const peaCostBasisEur = peaPositions.reduce((sum, p) => sum + p.costBasisEur, 0);
  const peaUnrealizedPnlEur = peaCurrentValueEur - peaCostBasisEur;

  const depositCap =
    data.pea?.depositCap && data.pea.depositCap > 0
      ? data.pea.depositCap
      : DEFAULT_PEA_DEPOSIT_CAP;
  const openedAt = data.pea?.openedAt || null;
  const fiveYearMaturityDate = openedAt ? addYearsIso(openedAt, 5) : null;
  const todayIso = referenceDate.toISOString().slice(0, 10);

  let isTaxExempt = false;
  let daysUntilTaxExempt: number | null = null;
  let progressToFiveYearsPct = 0;

  if (openedAt && fiveYearMaturityDate) {
    const totalHorizonDays = Math.max(1, diffDaysUtc(openedAt, fiveYearMaturityDate));
    const remainingDays = diffDaysUtc(todayIso, fiveYearMaturityDate);
    if (remainingDays <= 0) {
      isTaxExempt = true;
      daysUntilTaxExempt = 0;
      progressToFiveYearsPct = 100;
    } else {
      isTaxExempt = false;
      daysUntilTaxExempt = remainingDays;
      const elapsed = Math.max(0, totalHorizonDays - remainingDays);
      progressToFiveYearsPct = Math.min(100, Math.max(0, (elapsed / totalHorizonDays) * 100));
    }
  }

  const activeSymbols = Array.from(new Set(positions.map((p) => p.symbol)));

  return {
    totalValueEur,
    totalCostBasisEur,
    totalGrossBuysEur,
    totalSellsProceedsEur,
    totalDividendsEur,
    totalRealizedPnlEur,
    totalUnrealizedPnlEur,
    totalPnlEur,
    totalReturnPct,
    dayChangeEur,
    dayChangePct,
    positions,
    closedPositions,
    allocationByClass,
    allocationByEnvelope,
    pea: {
      depositsEur: peaDepositsEur,
      depositCap,
      remainingCapEur: Math.max(0, depositCap - peaDepositsEur),
      capUsagePct: depositCap > 0 ? Math.min(100, (peaDepositsEur / depositCap) * 100) : 0,
      currentValueEur: peaCurrentValueEur,
      costBasisEur: peaCostBasisEur,
      unrealizedPnlEur: peaUnrealizedPnlEur,
      openedAt,
      fiveYearMaturityDate,
      isTaxExempt,
      daysUntilTaxExempt,
      progressToFiveYearsPct,
    },
    activeSymbols,
  };
}

function replayHoldingsUpToDate(
  sortedOrders: InvestmentOrder[],
  targetDate: string
): {
  quantities: Map<string, number>;
  costBasisByPosition: Map<string, number>;
  totalCostBasisEur: number;
} {
  const qtyByPosition = new Map<string, number>();
  const costBasisByPosition = new Map<string, number>();

  for (const order of sortedOrders) {
    if (order.date > targetDate) break;
    const symbol = order.symbol.toUpperCase();
    const posKey = `${symbol}::${order.envelope}`;
    const currentPosQty = qtyByPosition.get(posKey) || 0;

    if (order.type === "buy") {
      const buyCost = order.quantity * order.unitPriceEur + (order.feesEur || 0);
      qtyByPosition.set(posKey, currentPosQty + order.quantity);
      costBasisByPosition.set(posKey, (costBasisByPosition.get(posKey) || 0) + buyCost);
    } else if (order.type === "sell") {
      const sellQty = Math.min(order.quantity, currentPosQty);
      const prevBasis = costBasisByPosition.get(posKey) || 0;
      const basisRemoved = currentPosQty > QTY_EPSILON ? (prevBasis / currentPosQty) * sellQty : 0;
      const nextPosQty = currentPosQty - sellQty;
      if (nextPosQty <= QTY_EPSILON) {
        qtyByPosition.set(posKey, 0);
        costBasisByPosition.set(posKey, 0);
      } else {
        qtyByPosition.set(posKey, nextPosQty);
        costBasisByPosition.set(posKey, Math.max(0, prevBasis - basisRemoved));
      }
    }
  }

  const quantities = new Map<string, number>();
  for (const [posKey, posQty] of qtyByPosition.entries()) {
    if (posQty <= QTY_EPSILON) continue;
    const symbol = posKey.split("::")[0];
    quantities.set(symbol, (quantities.get(symbol) || 0) + posQty);
  }

  let totalCostBasisEur = 0;
  for (const val of costBasisByPosition.values()) {
    totalCostBasisEur += val;
  }

  return { quantities, costBasisByPosition, totalCostBasisEur };
}

function formatAxisLabel(timestamp: number, range: PortfolioRange): string {
  const d = new Date(timestamp);
  if (range === "1d") {
    return d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  }
  if (range === "5d") {
    return d.toLocaleDateString("fr-FR", { weekday: "short", day: "numeric" });
  }
  if (range === "1mo" || range === "6mo") {
    return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
  }
  return d.toLocaleDateString("fr-FR", { month: "short", year: "2-digit" });
}

function subtractDaysIso(baseDate: Date, days: number): string {
  const d = new Date(baseDate.getTime() - days * 86400000);
  return d.toISOString().slice(0, 10);
}

export function buildPortfolioHistorySeries(params: {
  orders: InvestmentOrder[];
  historiesBySymbol: Record<string, MarketHistoryPoint[]>;
  quotes: Record<string, MarketQuote>;
  range: PortfolioRange;
  benchmarkId?: PortfolioBenchmarkId;
  benchmarkHistory?: MarketHistoryPoint[];
  nowMs?: number;
}): PortfolioHistoryPoint[] {
  const {
    orders,
    historiesBySymbol,
    quotes,
    range,
    benchmarkId = "NONE",
    benchmarkHistory = [],
    nowMs = Date.now(),
  } = params;

  if (orders.length === 0) return [];

  const sortedOrders = [...orders]
    .map((o) => ({ ...o, symbol: o.symbol.trim().toUpperCase() }))
    .sort(compareOrdersChronological);

  const nowDate = new Date(nowMs);
  const todayIso = nowDate.toISOString().slice(0, 10);
  const livretMeta = PORTFOLIO_BENCHMARKS.find((b) => b.id === "LIVRET_A");
  const livretRate = livretMeta?.annualYieldRate ?? 0.024;

  // Fallback prix par ordre si Yahoo historique manque un ticker
  const fallbackOrderPrice = new Map<string, number>();
  for (const o of sortedOrders) {
    if (o.type === "buy" || (o.type === "sell" && o.unitPriceEur > 0)) {
      fallbackOrderPrice.set(o.symbol, o.unitPriceEur);
    }
  }

  // Cas 1 : Intraday / Court terme (1d, 5d) — grille horaire fusionnée + forward-fill
  if (range === "1d" || range === "5d") {
    const activeSymbols = Array.from(
      replayHoldingsUpToDate(sortedOrders, todayIso).quantities.entries()
    )
      .filter(([, q]) => q > QTY_EPSILON)
      .map(([sym]) => sym);

    const timestampSet = new Set<number>();
    const symbolPointMaps = new Map<string, Map<number, number>>();
    const latestKnownPrice = new Map<string, number>();

    for (const sym of activeSymbols) {
      const pts = [...(historiesBySymbol[sym] || [])].sort((a, b) => a.timestamp - b.timestamp);
      const map = new Map<number, number>();
      for (const pt of pts) {
        map.set(pt.timestamp, pt.closeEur);
        timestampSet.add(pt.timestamp);
      }
      symbolPointMaps.set(sym, map);

      // Prix initial avant le premier tick de la plage
      const q = quotes[sym];
      if (range === "1d" && q?.previousCloseEur && q.previousCloseEur > 0) {
        latestKnownPrice.set(sym, q.previousCloseEur);
      } else if (pts.length > 0) {
        latestKnownPrice.set(sym, pts[0].closeEur);
      } else if (q?.priceEur && q.priceEur > 0) {
        latestKnownPrice.set(sym, q.priceEur);
      } else {
        latestKnownPrice.set(sym, fallbackOrderPrice.get(sym) || 0);
      }
    }

    const benchMap = new Map<number, number>();
    let latestBenchPrice = 0;
    if (benchmarkId !== "NONE" && benchmarkId !== "LIVRET_A" && benchmarkHistory.length > 0) {
      const sortedBench = [...benchmarkHistory].sort((a, b) => a.timestamp - b.timestamp);
      latestBenchPrice = sortedBench[0].closeEur;
      for (const pt of sortedBench) {
        benchMap.set(pt.timestamp, pt.closeEur);
        timestampSet.add(pt.timestamp);
      }
    }

    const sortedTimestamps = Array.from(timestampSet).sort((a, b) => a - b);
    if (sortedTimestamps.length === 0) {
      // Fallback minimal sur 2 points (ouverture -> maintenant) si marché fermé / aucune bougie intraday
      const { quantities, totalCostBasisEur } = replayHoldingsUpToDate(sortedOrders, todayIso);
      let prevVal = 0;
      let currVal = 0;
      for (const [sym, q] of quantities.entries()) {
        if (q <= QTY_EPSILON) continue;
        const quote = quotes[sym];
        const currP = quote?.priceEur || fallbackOrderPrice.get(sym) || 0;
        const prevP = quote?.previousCloseEur || currP;
        prevVal += q * prevP;
        currVal += q * currP;
      }
      const startTs = nowMs - 3600000;
      return [
        {
          timestamp: startTs,
          date: todayIso,
          label: formatAxisLabel(startTs, range),
          valueEur: prevVal,
          investedEur: totalCostBasisEur,
          pnlEur: prevVal - totalCostBasisEur,
          pnlPct: totalCostBasisEur > 0 ? ((prevVal - totalCostBasisEur) / totalCostBasisEur) * 100 : 0,
        },
        {
          timestamp: nowMs,
          date: todayIso,
          label: formatAxisLabel(nowMs, range),
          valueEur: currVal,
          investedEur: totalCostBasisEur,
          pnlEur: currVal - totalCostBasisEur,
          pnlPct: totalCostBasisEur > 0 ? ((currVal - totalCostBasisEur) / totalCostBasisEur) * 100 : 0,
        },
      ];
    }

    const series: PortfolioHistoryPoint[] = [];
    let benchUnitsOnIntraday = 0;
    let firstBenchInitialized = false;
    let firstTimestamp = sortedTimestamps[0];

    for (const ts of sortedTimestamps) {
      const pointIso = new Date(ts).toISOString().slice(0, 10);
      const effectiveIso = range === "1d" && pointIso < todayIso ? pointIso : pointIso;
      // Pour 1d, on inclut au moins les ordres d'aujourd'hui dès qu'on est dans la journée
      const replayIso = range === "1d" ? todayIso : effectiveIso;
      const { quantities, totalCostBasisEur } = replayHoldingsUpToDate(sortedOrders, replayIso);

      let valueEur = 0;
      for (const sym of activeSymbols) {
        const tickPrice = symbolPointMaps.get(sym)?.get(ts);
        if (tickPrice !== undefined && tickPrice > 0) {
          latestKnownPrice.set(sym, tickPrice);
        }
        const heldQty = quantities.get(sym) || 0;
        if (heldQty > QTY_EPSILON) {
          valueEur += heldQty * (latestKnownPrice.get(sym) || 0);
        }
      }

      if (benchmarkId === "CW8.PA" || benchmarkId === "ESE.PA") {
        const bp = benchMap.get(ts);
        if (bp !== undefined && bp > 0) latestBenchPrice = bp;
        if (!firstBenchInitialized && latestBenchPrice > 0 && valueEur > 0) {
          benchUnitsOnIntraday = valueEur / latestBenchPrice;
          firstBenchInitialized = true;
        }
      } else if (benchmarkId === "LIVRET_A" && !firstBenchInitialized && valueEur > 0) {
        benchUnitsOnIntraday = valueEur;
        firstTimestamp = ts;
        firstBenchInitialized = true;
      }

      let benchmarkEur: number | undefined;
      if (benchmarkId === "LIVRET_A" && firstBenchInitialized) {
        const elapsedDays = Math.max(0, (ts - firstTimestamp) / 86400000);
        benchmarkEur = benchUnitsOnIntraday * Math.pow(1 + livretRate, elapsedDays / 365);
      } else if ((benchmarkId === "CW8.PA" || benchmarkId === "ESE.PA") && firstBenchInitialized && latestBenchPrice > 0) {
        benchmarkEur = benchUnitsOnIntraday * latestBenchPrice;
      }

      const pnlEur = valueEur - totalCostBasisEur;
      series.push({
        timestamp: ts,
        date: pointIso,
        label: formatAxisLabel(ts, range),
        valueEur,
        investedEur: totalCostBasisEur,
        pnlEur,
        pnlPct: totalCostBasisEur > 0 ? (pnlEur / totalCostBasisEur) * 100 : 0,
        ...(benchmarkEur !== undefined ? { benchmarkEur } : {}),
      });
    }

    // Dernier point calé sur les cours live exacts pour cohérence parfaite avec les KPIs
    const lastPt = series[series.length - 1];
    if (lastPt) {
      const { quantities, totalCostBasisEur } = replayHoldingsUpToDate(sortedOrders, todayIso);
      let liveVal = 0;
      for (const [sym, q] of quantities.entries()) {
        if (q <= QTY_EPSILON) continue;
        liveVal += q * (quotes[sym]?.priceEur || latestKnownPrice.get(sym) || 0);
      }
      if (liveVal > 0 && Math.abs(liveVal - lastPt.valueEur) > 0.01) {
        const pnlEur = liveVal - totalCostBasisEur;
        series.push({
          timestamp: Math.max(nowMs, lastPt.timestamp + 60000),
          date: todayIso,
          label: formatAxisLabel(nowMs, range),
          valueEur: liveVal,
          investedEur: totalCostBasisEur,
          pnlEur,
          pnlPct: totalCostBasisEur > 0 ? (pnlEur / totalCostBasisEur) * 100 : 0,
          ...(lastPt.benchmarkEur !== undefined ? { benchmarkEur: lastPt.benchmarkEur } : {}),
        });
      }
    }

    return series;
  }

  // Cas 2 : Plages journalières / multi-mois (1mo, 6mo, 1y, max)
  const firstOrderDate = sortedOrders[0].date;
  let windowStartDate = firstOrderDate;
  if (range === "1mo") windowStartDate = subtractDaysIso(nowDate, 30);
  else if (range === "6mo") windowStartDate = subtractDaysIso(nowDate, 180);
  else if (range === "1y") windowStartDate = subtractDaysIso(nowDate, 365);

  const effectiveStartDate =
    firstOrderDate > windowStartDate ? firstOrderDate : windowStartDate;

  const daySet = new Set<string>([effectiveStartDate, todayIso]);
  const symbolDailyPrices = new Map<string, Map<string, number>>();
  const initialDailyPrice = new Map<string, number>();

  const involvedSymbols = Array.from(new Set(sortedOrders.map((o) => o.symbol)));
  for (const sym of involvedSymbols) {
    const pts = [...(historiesBySymbol[sym] || [])].sort((a, b) => a.timestamp - b.timestamp);
    const dayMap = new Map<string, number>();
    let lastPriceBeforeStart: number | null = null;
    for (const pt of pts) {
      dayMap.set(pt.date, pt.closeEur);
      if (pt.date <= effectiveStartDate) {
        lastPriceBeforeStart = pt.closeEur;
      }
      if (pt.date >= effectiveStartDate && pt.date <= todayIso) {
        daySet.add(pt.date);
      }
    }
    symbolDailyPrices.set(sym, dayMap);

    const firstAvailable = pts.length > 0 ? pts[0].closeEur : fallbackOrderPrice.get(sym) || 0;
    initialDailyPrice.set(
      sym,
      lastPriceBeforeStart !== null ? lastPriceBeforeStart : firstAvailable
    );
  }

  // Ajouter aussi les dates d'ordres >= effectiveStartDate pour capturer les achats exacts (ex: week-end/aujourd'hui)
  for (const o of sortedOrders) {
    if (o.date >= effectiveStartDate && o.date <= todayIso) {
      daySet.add(o.date);
    }
  }

  // Benchmark quotidien
  const benchDailyPrices = new Map<string, number>();
  let latestBenchDaily = 0;
  if (benchmarkId !== "NONE" && benchmarkId !== "LIVRET_A" && benchmarkHistory.length > 0) {
    const sortedBench = [...benchmarkHistory].sort((a, b) => a.timestamp - b.timestamp);
    for (const pt of sortedBench) {
      benchDailyPrices.set(pt.date, pt.closeEur);
      if (pt.date <= effectiveStartDate || latestBenchDaily === 0) {
        latestBenchDaily = pt.closeEur;
      }
      if (pt.date >= effectiveStartDate && pt.date <= todayIso) {
        daySet.add(pt.date);
      }
    }
  }

  const sortedDays = Array.from(daySet).sort((a, b) => a.localeCompare(b));
  const runningPrices = new Map<string, number>(initialDailyPrice);

  // Etat simulation benchmark par flux de trésorerie
  let benchUnits = 0;
  let livretBalance = 0;
  let prevDayForLivret = sortedDays[0];
  let orderCursor = 0;

  // Amorcer le benchmark avec le capital déjà investi avant effectiveStartDate (si range < max)
  const initialReplay = replayHoldingsUpToDate(sortedOrders, effectiveStartDate);
  let initialPortfolioValue = 0;
  for (const sym of involvedSymbols) {
    const p = symbolDailyPrices.get(sym)?.get(effectiveStartDate) ?? runningPrices.get(sym) ?? 0;
    if (p > 0) runningPrices.set(sym, p);
    initialPortfolioValue += (initialReplay.quantities.get(sym) || 0) * (runningPrices.get(sym) || 0);
  }

  // Sauter les ordres avant effectiveStartDate (leur valeur de départ amorce le benchmark équitablement)
  while (orderCursor < sortedOrders.length && sortedOrders[orderCursor].date < effectiveStartDate) {
    orderCursor++;
  }
  if (initialPortfolioValue > 0) {
    const bp0 = benchDailyPrices.get(effectiveStartDate) ?? latestBenchDaily;
    if (bp0 > 0) benchUnits = initialPortfolioValue / bp0;
    livretBalance = initialPortfolioValue;
  }

  const series: PortfolioHistoryPoint[] = [];

  for (let i = 0; i < sortedDays.length; i++) {
    const day = sortedDays[i];
    const ts = Date.parse(`${day}T12:00:00Z`);

    // 1. Mettre à jour les cours forward-filled du jour
    for (const sym of involvedSymbols) {
      const p = symbolDailyPrices.get(sym)?.get(day);
      if (p !== undefined && p > 0) {
        runningPrices.set(sym, p);
      }
    }
    const benchP = benchDailyPrices.get(day);
    if (benchP !== undefined && benchP > 0) {
      latestBenchDaily = benchP;
    }

    // 2. Intérêts Livret A depuis le jour précédent
    if (benchmarkId === "LIVRET_A" && i > 0 && livretBalance > 0) {
      const dtDays = Math.max(0, diffDaysUtc(prevDayForLivret, day));
      livretBalance *= Math.pow(1 + livretRate, dtDays / 365);
    }
    prevDayForLivret = day;

    // 3. Appliquer les nouveaux flux (achats/ventes) du jour au simulateur benchmark
    while (orderCursor < sortedOrders.length && sortedOrders[orderCursor].date <= day) {
      const o = sortedOrders[orderCursor];
      if (o.type === "buy") {
        const cashIn = o.quantity * o.unitPriceEur + (o.feesEur || 0);
        if (latestBenchDaily > 0) benchUnits += cashIn / latestBenchDaily;
        livretBalance += cashIn;
      } else if (o.type === "sell") {
        const cashOut = Math.max(0, o.quantity * o.unitPriceEur - (o.feesEur || 0));
        if (latestBenchDaily > 0) benchUnits = Math.max(0, benchUnits - cashOut / latestBenchDaily);
        livretBalance = Math.max(0, livretBalance - cashOut);
      }
      orderCursor++;
    }

    // 4. Valorisation du portefeuille réel à date `day`
    const { quantities, totalCostBasisEur } = replayHoldingsUpToDate(sortedOrders, day);
    let valueEur = 0;
    for (const [sym, qty] of quantities.entries()) {
      if (qty <= QTY_EPSILON) continue;
      // Pour aujourd'hui, privilégier la cote live exacte si disponible
      const price =
        day === todayIso && quotes[sym]?.priceEur && quotes[sym].priceEur > 0
          ? quotes[sym].priceEur
          : runningPrices.get(sym) || quotes[sym]?.priceEur || fallbackOrderPrice.get(sym) || 0;
      valueEur += qty * price;
    }

    let benchmarkEur: number | undefined;
    if (benchmarkId === "LIVRET_A") {
      benchmarkEur = livretBalance;
    } else if ((benchmarkId === "CW8.PA" || benchmarkId === "ESE.PA") && latestBenchDaily > 0) {
      benchmarkEur = benchUnits * latestBenchDaily;
    }

    const pnlEur = valueEur - totalCostBasisEur;
    series.push({
      timestamp: ts,
      date: day,
      label: formatAxisLabel(ts, range),
      valueEur,
      investedEur: totalCostBasisEur,
      pnlEur,
      pnlPct: totalCostBasisEur > 0 ? (pnlEur / totalCostBasisEur) * 100 : 0,
      ...(benchmarkEur !== undefined ? { benchmarkEur } : {}),
    });
  }

  return series;
}
