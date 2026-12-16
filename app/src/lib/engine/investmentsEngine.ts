/** Investissements : portefeuille réel, performance hors versements, DCA. */
import { formatMonthLabel, formatPercent, formatShortMonthLabel, roundPercentagesTo100 } from "../format";
import type { DcaMonthItem, EnvelopeSummaryItem, InvestmentRangeKey, InvestmentsComputedData, LatentGainPoint, MonthKey, PerfPoint30d, PortfolioEvolutionPoint, PortfolioRangeKey, PortfolioRangeSeries, PositionBrandKey, PositionItem } from "../financeTypes";
import { buildPortfolioHistorySeries, computePortfolioSummary, type MarketHistoryPoint, type MarketQuote, type PortfolioHistoryPoint } from "../investmentCalculations";
import { SEED_INVESTMENTS_BY_MONTH, type SeedInvestmentsMonth } from "../seedData";
import { type InvestmentEnvelope, type InvestmentsData, type KronaSettings, isDcaContribution } from "../types";
import { round2, isValidMonthKey, shiftMonthKey } from "./shared";
import { buildDotMatrixFromSeries } from "./chartSeries";

/**
 * Performance d'une période hors versements : variation de la plus-value rapportée au
 * capital engagé (valeur de départ + versements de la période). Un achat n'est pas un gain.
 */
export function computePeriodReturn(
  raw: readonly Pick<PortfolioHistoryPoint, "valueEur" | "investedEur" | "pnlEur">[],
  fallback: { amount: number; pct: number } = { amount: 0, pct: 0 }
): { amount: number; pct: number } {
  const start = raw[0];
  const end = raw[raw.length - 1];
  // Historique trop court (portefeuille récent) : performance depuis l'ouverture.
  if (!start || !end || raw.length < 2) return fallback;
  const amount = round2(end.pnlEur - start.pnlEur);
  const engaged = start.valueEur + Math.max(0, end.investedEur - start.investedEur);
  const pct = engaged > 0 ? Math.round((amount / engaged) * 1000) / 10 : 0;
  return { amount, pct };
}

export const EMPTY_INVESTMENTS_SEED: SeedInvestmentsMonth = {
  positions: [],
  dcaInvested: 0,
  dcaHistory: [],
  latentGainHistory: [],
  perf30d: [],
  evolution: {
    "1m": { subtitle: "Valorisation et capital investi · 30 derniers jours", deltaPct: 0, points: [] },
    "6m": { subtitle: "Valorisation et capital investi · 6 derniers mois", deltaPct: 0, points: [] },
    "1a": { subtitle: "Valorisation et capital investi · 12 derniers mois", deltaPct: 0, points: [] },
    max: { subtitle: "Valorisation et capital investi · Depuis l'ouverture", deltaPct: 0, points: [] },
  },
  homeRanges: {
    "5j": { points: [], labels: [] },
    "1m": { points: [], labels: [] },
    "1a": { points: [], labels: [] },
  },
  newsSets: [],
  updatedLabel: "Aucune donnée",
};

export const ENVELOPE_COLORS_DEFAULT: Record<string, string> = {
  pea: "#4566ff",
  "trade-republic": "#a163f0",
};

export const ENVELOPE_PALETTE = [
  "#4566ff",
  "#a163f0",
  "#02d05c",
  "#ff9008",
  "#38bdf8",
  "#f43f5e",
  "#eab308",
];

export function resolveInvestmentsMonthSeed(
  monthKey: MonthKey,
  investmentsByMonth: Record<MonthKey, SeedInvestmentsMonth> = SEED_INVESTMENTS_BY_MONTH
): SeedInvestmentsMonth {
  if (investmentsByMonth[monthKey]) {
    return investmentsByMonth[monthKey];
  }
  const keys = Object.keys(investmentsByMonth).sort((a, b) => b.localeCompare(a));
  return (keys[0] ? investmentsByMonth[keys[0]] : undefined) ?? EMPTY_INVESTMENTS_SEED;
}

export function inferPositionBrandKey(symbol: string, name: string): PositionBrandKey | undefined {
  const combined = `${symbol} ${name}`.toLowerCase();
  if (combined.includes("amundi") || combined.includes("cw8") || combined.includes("paeem") || combined.includes("dcam") || combined.includes("psp5") || combined.includes("pust")) {
    return "amundi";
  }
  if (combined.includes("aapl") || combined.includes("apple")) return "apple";
  if (combined.includes("msft") || combined.includes("microsoft")) return "microsoft";
  if (combined.includes("mc.pa") || combined.includes("lvmh")) return "lvmh";
  if (combined.includes("nvda") || combined.includes("nvidia")) return "nvidia";
  return undefined;
}

export function formatEnvelopeDisplay(envelope: InvestmentEnvelope): { slug: string; label: string } {
  switch (envelope) {
    case "PEA":
      return { slug: "pea", label: "PEA BoursoBank" };
    case "CTO":
      return { slug: "trade-republic", label: "Trade Republic" };
    case "Or & Matières":
      return { slug: "or", label: "Or & Matières" };
    case "Assurance Vie":
      return { slug: "assurance-vie", label: "Assurance Vie" };
    case "Crypto":
      return { slug: "crypto", label: "Crypto" };
    default:
      return { slug: "autre", label: "Autre" };
  }
}

export function formatAssetClassDisplay(assetClass: string): string {
  if (assetClass === "Action") return "Actions";
  if (assetClass === "Or & Métaux") return "Or & Matières";
  return assetClass || "Autre";
}

export function sampleHistoryPoints<T>(points: readonly T[], maxPoints: number): T[] {
  if (points.length <= maxPoints || maxPoints <= 1) {
    return [...points];
  }
  const sampled: T[] = [];
  const lastIdx = points.length - 1;
  for (let i = 0; i < maxPoints; i++) {
    const idx = i === maxPoints - 1 ? lastIdx : Math.round((i / (maxPoints - 1)) * lastIdx);
    sampled.push(points[idx]);
  }
  return sampled;
}

export function formatUniqueAxisLabels(
  points: readonly PortfolioHistoryPoint[],
  mode: "day" | "month"
): Array<{ label: string; fullLabel: string; pt: PortfolioHistoryPoint }> {
  const monthKeys = points.map((pt) => pt.date.slice(0, 7));
  const hasDuplicateMonth =
    mode === "month" && new Set(monthKeys).size < points.length;
  const hasDuplicateDay =
    mode === "day" && new Set(points.map((pt) => pt.date)).size < points.length;
  const used = new Set<string>();

  return points.map((pt) => {
    const d = new Date(`${pt.date}T12:00:00Z`);
    const baseLabel = Number.isNaN(d.getTime())
      ? pt.label
      : mode === "day"
        ? hasDuplicateDay
          ? d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", timeZone: "UTC" })
          : d.toLocaleDateString("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" })
        : hasDuplicateMonth
          ? d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", timeZone: "UTC" })
          : d.toLocaleDateString("fr-FR", { month: "short", year: "2-digit", timeZone: "UTC" });
    const fullLabel = Number.isNaN(d.getTime())
      ? pt.date
      : d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

    let label = baseLabel;
    if (used.has(label)) {
      const alt = Number.isNaN(d.getTime())
        ? `${baseLabel} (${pt.date})`
        : d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", timeZone: "UTC" });
      label = used.has(alt) ? pt.date : alt;
    }
    used.add(label);
    return { label, fullLabel, pt };
  });
}

export function buildRealInvestmentsBundle({
  realInvestments,
  marketQuotes = {},
  marketHistories = {},
  selectedMonth,
  settings,
}: {
  realInvestments: InvestmentsData;
  marketQuotes?: Record<string, MarketQuote>;
  marketHistories?: Record<string, MarketHistoryPoint[]>;
  selectedMonth: MonthKey;
  settings: KronaSettings;
}): {
  computed: InvestmentsComputedData;
  homeRanges: Record<
    InvestmentRangeKey,
    { points: number[]; labels: string[]; /** Performance hors versements. */ returnPct?: number; sinceOpening?: boolean }
  >;
} {
  const referenceMonth = isValidMonthKey(selectedMonth)
    ? selectedMonth
    : new Date().toISOString().slice(0, 7);

  // Suivi DCA sur les 5 derniers mois (même si le portefeuille est vide)
  const dcaHistory: DcaMonthItem[] = [];
  for (let i = -4; i <= 0; i++) {
    const mk = shiftMonthKey(referenceMonth, i);
    // Seuls les versements programmés comptent dans le DCA ; un apport initial ou un
    // renforcement ponctuel est suivi à part (sinon « 7 785 € / 100 € prévus »).
    let invested = 0;
    let oneOff = 0;
    for (const o of realInvestments.orders) {
      if (o.type !== "buy" || o.date.slice(0, 7) !== mk) continue;
      const amount = o.quantity * o.unitPriceEur + (o.feesEur || 0);
      if (isDcaContribution(o, settings.monthlyDcaGoal)) invested += amount;
      else oneOff += amount;
    }
    dcaHistory.push({
      monthKey: mk,
      month: formatShortMonthLabel(mk),
      fullLabel: formatMonthLabel(mk),
      planned: settings.monthlyDcaGoal,
      invested: round2(invested),
      oneOff: round2(oneOff),
    });
  }
  const dcaInvested = dcaHistory[dcaHistory.length - 1]?.invested ?? 0;
  const dcaOneOff = dcaHistory[dcaHistory.length - 1]?.oneOff ?? 0;

  if (realInvestments.orders.length === 0) {
    return {
      computed: {
        key: referenceMonth,
        monthLabel: formatMonthLabel(referenceMonth),
        patrimoineInvesti: { value: 0, yearlyDelta: "0,0 %" },
        plusValueLatente: { value: 0, percent: 0, history: [] },
        capitalInvesti: {
          value: 0,
          monthsCount: 0,
          dotMatrix: [],
          highlightStart: 0,
          highlightEnd: 0,
        },
        performance30j: { percent: 0, amountDelta: 0, sparkline: [] },
        evolution: {
          "1m": { subtitle: "Valorisation et capital investi · 30 derniers jours", deltaPct: 0, points: [] },
          "6m": { subtitle: "Valorisation et capital investi · 6 derniers mois", deltaPct: 0, points: [] },
          "1a": { subtitle: "Valorisation et capital investi · 12 derniers mois", deltaPct: 0, points: [] },
          max: { subtitle: "Valorisation et capital investi · Depuis l'ouverture", deltaPct: 0, points: [] },
        },
        positions: [],
        envelopes: [],
        envelopeOptions: [{ key: "all", label: "Tous" }],
        dca: {
          monthLabel: formatMonthLabel(referenceMonth),
          planned: settings.monthlyDcaGoal,
          invested: 0,
          history: dcaHistory,
        },
        newsSets: [],
        updatedLabel: "Aucune position",
      },
      homeRanges: {
        "5j": { points: [], labels: [] },
        "1m": { points: [], labels: [] },
        "1a": { points: [], labels: [] },
      },
    };
  }

  const summary = computePortfolioSummary(realInvestments, marketQuotes);
  const positions: PositionItem[] = summary.positions.map((pos) => {
    const envMeta = formatEnvelopeDisplay(pos.envelope);
    const brandKey = inferPositionBrandKey(pos.symbol, pos.name);
    const histPts = (marketHistories[pos.symbol] || [])
      .map((p) => p.closeEur)
      .filter((v) => Number.isFinite(v) && v > 0);
    const sparkline =
      histPts.length >= 2
        ? sampleHistoryPoints(histPts, 10)
        : [round2(pos.pruEur), round2(pos.currentPriceEur)];

    return {
      id: pos.key,
      symbol: pos.symbol,
      name: pos.name,
      ticker: pos.symbol.replace(/\.(PA|DE|AS|L|SW|MI)$/i, ""),
      ...(brandKey ? { brandKey } : {}),
      envelope: envMeta.slug,
      envelopeLabel: envMeta.label,
      assetClass: formatAssetClassDisplay(pos.assetClass),
      value: round2(pos.currentValueEur),
      invested: round2(pos.costBasisEur),
      gainPct: round2(pos.unrealizedPnlPct),
      accentColor:
        brandKey === "amundi"
          ? "#009fe3"
          : brandKey === "lvmh"
            ? "#d4af37"
            : brandKey === "nvidia"
              ? "#76B900"
              : ENVELOPE_COLORS_DEFAULT[envMeta.slug] ?? "#4566ff",
      sparkline,
    };
  });

  const envelopeMap = new Map<string, { label: string; amount: number }>();
  for (const pos of positions) {
    const prev = envelopeMap.get(pos.envelope);
    if (prev) {
      prev.amount = round2(prev.amount + pos.value);
    } else {
      envelopeMap.set(pos.envelope, { label: pos.envelopeLabel, amount: round2(pos.value) });
    }
  }
  const envelopeEntries = Array.from(envelopeMap.entries()).sort((a, b) => b[1].amount - a[1].amount);
  const envelopeShares = roundPercentagesTo100(envelopeEntries.map(([, e]) => e.amount), 0);
  const envelopes: EnvelopeSummaryItem[] = envelopeEntries.map(([id, entry], idx) => ({
    id,
    label: entry.label,
    amount: entry.amount,
    sharePct: envelopeShares[idx] ?? 0,
    color: ENVELOPE_COLORS_DEFAULT[id] ?? ENVELOPE_PALETTE[idx % ENVELOPE_PALETTE.length],
  }));
  const envelopeOptions = [
    { key: "all", label: "Tous" },
    ...envelopeEntries.map(([id, entry]) => ({ key: id, label: entry.label })),
  ];

  const raw5d = buildPortfolioHistorySeries({
    orders: realInvestments.orders,
    historiesBySymbol: marketHistories,
    quotes: marketQuotes,
    range: "5d",
  });
  const raw1m = buildPortfolioHistorySeries({
    orders: realInvestments.orders,
    historiesBySymbol: marketHistories,
    quotes: marketQuotes,
    range: "1mo",
  });
  const raw6m = buildPortfolioHistorySeries({
    orders: realInvestments.orders,
    historiesBySymbol: marketHistories,
    quotes: marketQuotes,
    range: "6mo",
  });
  const raw1y = buildPortfolioHistorySeries({
    orders: realInvestments.orders,
    historiesBySymbol: marketHistories,
    quotes: marketQuotes,
    range: "1y",
  });
  const rawMax = buildPortfolioHistorySeries({
    orders: realInvestments.orders,
    historiesBySymbol: marketHistories,
    quotes: marketQuotes,
    range: "max",
  });

  const periodReturn = (raw: readonly PortfolioHistoryPoint[]) =>
    computePeriodReturn(raw, {
      amount: round2(summary.totalUnrealizedPnlEur),
      pct: round2(summary.totalReturnPct),
    });

  const buildEvolutionSeries = (
    raw: readonly PortfolioHistoryPoint[],
    subtitle: string,
    maxPts: number,
    mode: "day" | "month"
  ): PortfolioRangeSeries => {
    const sampled = sampleHistoryPoints(raw, maxPts);
    const labeled = formatUniqueAxisLabels(sampled, mode);
    const points: PortfolioEvolutionPoint[] = labeled.map(({ label, fullLabel, pt }) => ({
      label,
      fullLabel,
      value: round2(pt.valueEur),
      invested: round2(pt.investedEur),
    }));
    const deltaPct = periodReturn(raw).pct;
    return { subtitle, deltaPct, points };
  };

  const evolution: Record<PortfolioRangeKey, PortfolioRangeSeries> = {
    "1m": buildEvolutionSeries(raw1m, "Valorisation et capital investi · 30 derniers jours", 8, "day"),
    "6m": buildEvolutionSeries(raw6m, "Valorisation et capital investi · 6 derniers mois", 7, "month"),
    "1a": buildEvolutionSeries(raw1y, "Valorisation et capital investi · 12 derniers mois", 10, "month"),
    max: buildEvolutionSeries(rawMax, "Valorisation et capital investi · Depuis l'ouverture", 10, "month"),
  };

  const sampledPerf30 = formatUniqueAxisLabels(sampleHistoryPoints(raw1m, 10), "day");
  const perfStartPnl = sampledPerf30[0]?.pt.pnlEur ?? summary.totalUnrealizedPnlEur;
  const { amount: perfAmountDelta, pct: perfPct } = periodReturn(raw1m);
  const perf30d: PerfPoint30d[] = sampledPerf30.map(({ label, pt }) => ({
    dateLabel: label,
    value: round2(pt.valueEur),
    // Gain ou perte de marché depuis le début de la période (hors versements).
    deltaAmount: round2(pt.pnlEur - perfStartPnl),
  }));

  const latentGainHistory: LatentGainPoint[] = formatUniqueAxisLabels(
    sampleHistoryPoints(raw1y, 24),
    "day"
  ).map(({ label, pt }) => ({
    month: label,
    value: round2(pt.pnlEur),
  }));

  const buyMonthsCount = new Set(
    realInvestments.orders.filter((o) => o.type === "buy").map((o) => o.date.slice(0, 7))
  ).size;

  const investedSeries = raw1y.map((p) => p.investedEur);
  const capitalDots = buildDotMatrixFromSeries(
    investedSeries.length > 0 ? investedSeries : [summary.totalCostBasisEur]
  );

  // Portefeuille de moins d'un an : la « performance 1 an » n'existe pas encore. On affiche alors
  // la plus/moins-value depuis l'ouverture, le même chiffre que la carte Moins-value.
  const firstTimestamp = rawMax[0]?.timestamp;
  const historyUnderOneYear =
    typeof firstTimestamp === "number" && Date.now() - firstTimestamp < 365 * 24 * 3600 * 1000;
  const latentPct =
    summary.totalCostBasisEur > 0
      ? Math.round(((summary.totalUnrealizedPnlEur / summary.totalCostBasisEur) * 100) * 10) / 10
      : 0;
  const yearlyDeltaPct = historyUnderOneYear ? latentPct : evolution["1a"].deltaPct;
  const yearlyDelta = `${yearlyDeltaPct >= 0 ? "+" : "-"}${formatPercent(Math.abs(yearlyDeltaPct), 1)}`;

  const toHomeRange = (raw: readonly PortfolioHistoryPoint[], maxPts: number, mode: "day" | "month") => {
    const labeled = formatUniqueAxisLabels(sampleHistoryPoints(raw, maxPts), mode);
    return {
      points: labeled.map((x) => round2(x.pt.valueEur)),
      labels: labeled.map((x) => x.label),
      returnPct: periodReturn(raw).pct,
    };
  };

  return {
    computed: {
      key: referenceMonth,
      monthLabel: formatMonthLabel(referenceMonth),
      patrimoineInvesti: {
        value: round2(summary.totalValueEur),
        yearlyDelta,
      },
      plusValueLatente: {
        value: round2(summary.totalUnrealizedPnlEur),
        percent: latentPct,
        history: latentGainHistory,
      },
      capitalInvesti: {
        value: round2(summary.totalCostBasisEur),
        monthsCount: buyMonthsCount,
        ...capitalDots,
      },
      performance30j: {
        percent: perfPct,
        amountDelta: perfAmountDelta,
        sparkline: perf30d,
      },
      evolution,
      positions,
      envelopes,
      envelopeOptions,
      dca: {
        monthLabel: formatMonthLabel(referenceMonth),
        planned: settings.monthlyDcaGoal,
        invested: dcaInvested,
        oneOffInvested: dcaOneOff,
        history: dcaHistory,
      },
      newsSets: [],
      updatedLabel: "Cours en direct",
    },
    homeRanges: {
      "5j": toHomeRange(raw5d, 7, "day"),
      "1m": toHomeRange(raw1m, 8, "day"),
      "1a": {
        ...toHomeRange(raw1y, 10, "month"),
        ...(historyUnderOneYear ? { returnPct: latentPct, sinceOpening: true } : {}),
      },
    },
  };
}

export function computeInvestmentsData({
  selectedMonth,
  settings,
  investmentsByMonth = SEED_INVESTMENTS_BY_MONTH,
  realInvestments,
  marketQuotes,
  marketHistories,
}: {
  selectedMonth: MonthKey;
  settings: KronaSettings;
  investmentsByMonth?: Record<MonthKey, SeedInvestmentsMonth>;
  realInvestments?: InvestmentsData;
  marketQuotes?: Record<string, MarketQuote>;
  marketHistories?: Record<string, MarketHistoryPoint[]>;
}): InvestmentsComputedData {
  if (realInvestments) {
    return buildRealInvestmentsBundle({
      realInvestments,
      marketQuotes,
      marketHistories,
      selectedMonth,
      settings,
    }).computed;
  }

  const seed = resolveInvestmentsMonthSeed(selectedMonth, investmentsByMonth);
  const positions = seed.positions;

  const patrimoineValue = round2(positions.reduce((sum, p) => sum + p.value, 0));
  const capitalValue = round2(positions.reduce((sum, p) => sum + p.invested, 0));
  const latentValue = round2(patrimoineValue - capitalValue);
  const latentPct =
    capitalValue > 0 ? Math.round(((latentValue / capitalValue) * 100) * 10) / 10 : 0;

  // Regroupement dynamique par enveloppe (compatible avec tout futur courtier / API)
  const envelopeMap = new Map<string, { label: string; amount: number }>();
  for (const pos of positions) {
    const envId = pos.envelope || "autre";
    const envLabel = pos.envelopeLabel || pos.envelope || "Autre";
    const prev = envelopeMap.get(envId);
    if (prev) {
      prev.amount = round2(prev.amount + pos.value);
    } else {
      envelopeMap.set(envId, { label: envLabel, amount: round2(pos.value) });
    }
  }
  const envelopeEntries = Array.from(envelopeMap.entries()).sort(
    (a, b) => b[1].amount - a[1].amount
  );
  const envelopeShares = roundPercentagesTo100(
    envelopeEntries.map(([, e]) => e.amount),
    0
  );
  const envelopes: EnvelopeSummaryItem[] = envelopeEntries.map(([id, entry], idx) => ({
    id,
    label: entry.label,
    amount: entry.amount,
    sharePct: envelopeShares[idx] ?? 0,
    color: ENVELOPE_COLORS_DEFAULT[id] ?? ENVELOPE_PALETTE[idx % ENVELOPE_PALETTE.length],
  }));
  const envelopeOptions = [
    { key: "all", label: "Tous" },
    ...envelopeEntries.map(([id, entry]) => ({
      key: id,
      label: entry.label,
    })),
  ];

  const perfPoints = seed.perf30d;
  const perfStart = perfPoints[0]?.value ?? patrimoineValue;
  const perfEnd = perfPoints[perfPoints.length - 1]?.value ?? patrimoineValue;
  const perfAmountDelta = round2(perfEnd - perfStart);
  const perfPct =
    perfStart > 0 ? Math.round(((perfAmountDelta / perfStart) * 100) * 10) / 10 : 0;

  const yearlyDeltaPct = seed.evolution["1a"]?.deltaPct ?? 0;
  const yearlyDelta = `${yearlyDeltaPct >= 0 ? "+" : "-"}${formatPercent(Math.abs(yearlyDeltaPct), 1)}`;

  const investedSeries = seed.evolution["1a"]?.points.map((p) => p.invested) ?? [];
  const capitalDots =
    positions.length === 0 && investedSeries.length === 0
      ? { dotMatrix: [], highlightStart: 0, highlightEnd: 0 }
      : buildDotMatrixFromSeries(
          investedSeries.length > 0 ? investedSeries : [capitalValue]
        );

  const dcaHistory = seed.dcaHistory.map((item, idx) =>
    idx === seed.dcaHistory.length - 1
      ? { ...item, planned: settings.monthlyDcaGoal }
      : item
  );

  return {
    key: selectedMonth,
    monthLabel: formatMonthLabel(selectedMonth),
    patrimoineInvesti: {
      value: patrimoineValue,
      yearlyDelta,
    },
    plusValueLatente: {
      value: latentValue,
      percent: latentPct,
      history: seed.latentGainHistory,
    },
    capitalInvesti: {
      value: capitalValue,
      monthsCount: positions.length > 0 ? 34 : 0,
      ...capitalDots,
    },
    performance30j: {
      percent: perfPct,
      amountDelta: perfAmountDelta,
      sparkline: perfPoints,
    },
    evolution: seed.evolution,
    positions,
    envelopes,
    envelopeOptions,
    dca: {
      monthLabel: formatMonthLabel(selectedMonth),
      planned: settings.monthlyDcaGoal,
      invested: seed.dcaInvested,
      history: dcaHistory,
    },
    newsSets: seed.newsSets,
    updatedLabel: seed.updatedLabel,
  };
}
