import { CATEGORIES, CategoryKey, resolveCategoryKey } from "./categories";
import { aggregateCashflow, classifyCashflowRole, spendingDelta } from "./cashflowRules";
import { findRefundSuggestion, isPeerCreditLabel } from "./refundMatching";
import {
  formatDayGroupLabel,
  formatDayShort,
  formatMonthLabel,
  formatEuro,
  formatPercent,
  formatRelativeDayLabel,
  formatShortMonthLabel,
  roundPercentagesTo100,
} from "./format";
import type {
  AccountFilterKey,
  CashflowPoint,
  CategoryUtilizationItem,
  DcaMonthItem,
  EnvelopeSummaryItem,
  HomeComputedData,
  InvestmentRangeKey,
  InvestmentsComputedData,
  LatentGainPoint,
  MonthKey,
  MonthOption,
  OperationItem,
  OperationsComputedMeta,
  PerfPoint30d,
  PortfolioEvolutionPoint,
  PortfolioRangeKey,
  PortfolioRangeSeries,
  PositionBrandKey,
  PositionItem,
  SubscriptionItem,
} from "./financeTypes";
import {
  buildPortfolioHistorySeries,
  computePortfolioSummary,
  type MarketHistoryPoint,
  type MarketQuote,
  type PortfolioHistoryPoint,
} from "./investmentCalculations";
import { SEED_INVESTMENTS_BY_MONTH, type SeedInvestmentsMonth } from "./seedData";
import { getEffectiveExclusionRules } from "./settings";
import {
  type AccountInfo,
  type InvestmentEnvelope,
  type InvestmentsData,
  type KronaSettings,
  type OperationOverrideMap,
  type Transaction,
  isDcaContribution,
  isInternalTransferTransaction,
} from "./types";

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

function normalizeMatch(value: string): string {
  return (value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

export function isValidMonthKey(key: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(key);
}

export function getDaysInMonth(monthKey: MonthKey): number {
  if (!isValidMonthKey(monthKey)) return 30;
  const [y, m] = monthKey.split("-").map(Number);
  return new Date(y, m, 0).getDate();
}

export function shiftMonthKey(monthKey: MonthKey, deltaMonths: number): MonthKey {
  if (!isValidMonthKey(monthKey)) return monthKey;
  const [y, m] = monthKey.split("-").map(Number);
  const d = new Date(y, m - 1 + deltaMonths, 1);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${yyyy}-${mm}`;
}

export function getAvailableMonths(
  transactions: readonly Transaction[],
  fallbackCurrentMonth: MonthKey
): MonthOption[] {
  const monthSet = new Set<string>();
  for (const tx of transactions) {
    const m = tx.month || (tx.date ? tx.date.slice(0, 7) : "");
    if (isValidMonthKey(m)) {
      monthSet.add(m);
    }
  }
  if (monthSet.size === 0 && isValidMonthKey(fallbackCurrentMonth)) {
    monthSet.add(fallbackCurrentMonth);
  }

  const sorted = Array.from(monthSet).sort((a, b) => b.localeCompare(a));
  const latestMonth = sorted[0] ?? fallbackCurrentMonth;

  return sorted.map((key) => ({
    key,
    label: formatMonthLabel(key),
    pill: key === latestMonth ? "Ce mois-ci" : formatMonthLabel(key),
    shortLabel: formatShortMonthLabel(key),
  }));
}

export function applyOperationOverrides(
  transactions: readonly Transaction[],
  overrides?: OperationOverrideMap
): Transaction[] {
  if (!overrides || Object.keys(overrides).length === 0) {
    return [...transactions];
  }
  return transactions.map((tx) => {
    const ov = overrides[tx.id];
    if (!ov) return tx;
    const categoryKey = ov.categoryKey ?? tx.categoryKey ?? resolveCategoryKey(tx.type);
    const label = CATEGORIES[categoryKey].label;
    return {
      ...tx,
      name: ov.name?.trim() || tx.name,
      categoryKey,
      type: label,
      isSubscription:
        tx.amount < 0 &&
        (categoryKey === "abonnements" ? true : tx.isSubscription && categoryKey !== "autre"),
      updatedAt: ov.updatedAt,
    };
  });
}

export function isTransactionExcluded(
  tx: Transaction,
  exclusionRules: readonly string[]
): boolean {
  return isInternalTransferTransaction(tx, exclusionRules);
}

export function resolveTransactionCategoryKey(tx: Transaction): CategoryKey {
  if (tx.categoryKey && CATEGORIES[tx.categoryKey]) {
    return tx.categoryKey;
  }
  return resolveCategoryKey(tx.type);
}

export function toOperationItems(
  transactions: readonly Transaction[],
  monthKey: MonthKey,
  exclusionRules: readonly string[],
  referenceDateIso: string
): OperationItem[] {
  return transactions
    .filter((tx) => (tx.month || tx.date.slice(0, 7)) === monthKey)
    .map((tx) => {
      const categoryKey = resolveTransactionCategoryKey(tx);
      const accountId = tx.accountId || tx.bankAccountHash || tx.bankAccountUid || "courant";
      const accountLabel =
        tx.account || (accountId === "carte" ? "Carte Bourso" : "Compte courant");
      const isExcluded = isTransactionExcluded(tx, exclusionRules);
      // Crédit « Autre » : à classer (neutre). S'il vient d'un proche, proposer la dépense d'origine.
      const needsReview = !isExcluded && tx.amount > 0 && classifyCashflowRole(tx.amount, categoryKey) === "neutral";
      const refundSuggestion =
        needsReview && isPeerCreditLabel(tx)
          ? findRefundSuggestion(tx, transactions, (c) => isTransactionExcluded(c, exclusionRules)) ?? undefined
          : undefined;
      return {
        id: tx.id,
        merchant: tx.name,
        categoryKey,
        dateIso: tx.date,
        dateGroupLabel: formatDayGroupLabel(tx.date, referenceDateIso),
        relativeDayLabel: formatRelativeDayLabel(tx.date, referenceDateIso),
        month: monthKey,
        amount: round2(tx.amount),
        isCredit: tx.amount > 0,
        isExcluded,
        isSubscription: Boolean(tx.isSubscription || categoryKey === "abonnements"),
        accountId,
        accountLabel,
        needsReview,
        refundSuggestion,
      };
    })
    .sort((a, b) => b.dateIso.localeCompare(a.dateIso));
}

const FIXED_CHARGE_SYNONYMS: Record<string, string[]> = {
  loyer: ["loyer", "bail", "foncier", "habitation"],
  assurance: ["assurance", "axa", "maif", "macif", "allianz", "gmf", "matmut", "mutuelle"],
  emprunt: ["emprunt", "credit immobilier", "pret immobilier", "echeance pret", "mensualite"],
  internet: ["internet", "fibre", "freebox", "livebox", "sfr", "bouygues telecom", "sosh", "red by sfr"],
  electricite: ["electricite", "edf", "engie", "totalenergies", "gaz"],
};

/** Mots trop génériques pour prouver à eux seuls qu'une charge est payée. */
const FIXED_CHARGE_STOPWORDS = new Set([
  "les", "des", "une", "pour", "mon", "mes", "son", "ses", "avec", "sur", "par",
  "charge", "charges", "fixe", "fixes", "mensuel", "mensuelle", "paiement", "prelevement",
  "virement", "agence", "frais", "compte", "facture", "abonnement",
]);

/** Écart de montant toléré entre la charge déclarée et le débit (variations de facture). */
function fixedChargeAmountMatches(chargeAmount: number, debitAmount: number): boolean {
  const debit = Math.abs(debitAmount);
  const tolerance = Math.max(5, chargeAmount * 0.2);
  return Math.abs(debit - chargeAmount) <= tolerance;
}

function toWordHaystack(value: string): string {
  return ` ${normalizeMatch(value).replace(/[^a-z0-9+]+/g, " ").replace(/\s+/g, " ").trim()} `;
}

/**
 * Une charge fixe est considérée payée si un débit du mois porte un de ses mots-clés
 * (mot entier, jamais une sous-chaîne) ET un montant proche du montant déclaré.
 * Chaque débit ne peut solder qu'une seule charge.
 */
function findFixedChargePayment(
  charge: { label: string; amount: number },
  monthDebits: readonly Transaction[],
  usedIds: Set<string>
): Transaction | null {
  const normCharge = toWordHaystack(charge.label).trim();
  if (!normCharge) return null;

  const keywords = new Set<string>([normCharge]);
  for (const token of normCharge.split(" ")) {
    if (token.length >= 3 && !FIXED_CHARGE_STOPWORDS.has(token)) keywords.add(token);
  }
  for (const [stem, aliases] of Object.entries(FIXED_CHARGE_SYNONYMS)) {
    if (normCharge.includes(stem)) {
      for (const alias of aliases) keywords.add(alias);
    }
  }

  for (const tx of monthDebits) {
    if (usedIds.has(tx.id)) continue;
    if (!fixedChargeAmountMatches(charge.amount, tx.amount)) continue;
    const haystack = toWordHaystack(`${tx.name} ${tx.rawName || ""} ${tx.rawLabel || ""}`);
    for (const kw of keywords) {
      if (haystack.includes(` ${kw} `)) return tx;
    }
  }
  return null;
}

export function computeRemainingFixedCharges(
  monthTransactions: readonly Transaction[],
  settings: KronaSettings,
  isCurrentMonth: boolean,
  exclusionRules: readonly string[]
): number {
  if (!isCurrentMonth || monthTransactions.length === 0 || settings.fixedCharges.length === 0) {
    return 0;
  }
  const activeDebits = monthTransactions.filter(
    (tx) => tx.amount < 0 && !isTransactionExcluded(tx, exclusionRules)
  );

  let remaining = 0;
  const usedIds = new Set<string>();
  for (const charge of settings.fixedCharges) {
    if (charge.amount <= 0) continue;
    const payment = findFixedChargePayment(charge, activeDebits, usedIds);
    if (payment) {
      usedIds.add(payment.id);
    } else {
      remaining += charge.amount;
    }
  }
  return round2(remaining);
}

export interface MonthFinancialSummary {
  monthKey: MonthKey;
  revenus: number;
  depenses: number;
  cashflowNet: number;
  remainingFixedCharges: number;
  resteAVivre: number;
  savingsRate: number;
  daysInMonth: number;
  elapsedDays: number;
  isCurrentMonth: boolean;
  dailyAverage: number;
  categoryTotals: Map<CategoryKey, number>;
}

export function computeMonthSummary(
  transactions: readonly Transaction[],
  monthKey: MonthKey,
  settings: KronaSettings,
  currentMonthKey: MonthKey,
  referenceDateIso: string,
  accountFilter: AccountFilterKey = "all"
): MonthFinancialSummary {
  const daysInMonth = getDaysInMonth(monthKey);
  const isCurrentMonth = monthKey === currentMonthKey;
  const parsedDay = Number(referenceDateIso.slice(8, 10));
  const elapsedDays =
    isCurrentMonth && Number.isFinite(parsedDay) && parsedDay >= 1
      ? Math.min(daysInMonth, parsedDay)
      : daysInMonth;

  const monthTxs = transactions.filter((tx) => {
    const m = tx.month || (tx.date ? tx.date.slice(0, 7) : "");
    if (m !== monthKey) return false;
    if (accountFilter !== "all") {
      const accId = tx.accountId || tx.bankAccountHash || tx.bankAccountUid || "courant";
      if (accId !== accountFilter) return false;
    }
    return true;
  });

  // Avoirs et remboursements réduisent leur catégorie ; un crédit « Autre » non qualifié reste neutre.
  const { revenus, depenses, categoryTotals } = aggregateCashflow(
    monthTxs
      .filter((tx) => !isTransactionExcluded(tx, getEffectiveExclusionRules(settings)))
      .map((tx) => ({ amount: tx.amount, categoryKey: resolveTransactionCategoryKey(tx) }))
  );
  const cashflowNet = round2(revenus - depenses);
  const savingsRate = revenus > 0 ? Math.round(((cashflowNet / revenus) * 100) * 10) / 10 : 0;

  const remainingFixedCharges = computeRemainingFixedCharges(
    monthTxs,
    settings,
    isCurrentMonth,
    getEffectiveExclusionRules(settings)
  );
  const resteAVivre = round2(cashflowNet - remainingFixedCharges);
  const dailyAverage = elapsedDays > 0 ? round2(depenses / elapsedDays) : 0;

  return {
    monthKey,
    revenus,
    depenses,
    cashflowNet,
    remainingFixedCharges,
    resteAVivre,
    savingsRate,
    daysInMonth,
    elapsedDays,
    isCurrentMonth,
    dailyAverage,
    categoryTotals,
  };
}

/** Variation affichée sur l'accueil : vide quand il n'y a rien à comparer (pas de flèche). */
function formatHomeDelta(current: number, previous: number, hasData: boolean): string {
  if (!hasData || previous === 0) return "";
  return formatSignedDeltaPercent(current, previous);
}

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

/** Au-delà de ±200 %, un pourcentage ne dit plus rien : on affiche l'écart en euros. */
const MAX_READABLE_DELTA_PERCENT = 200;

/**
 * Variation signée (« +12,4 % » ou « -340 € »). Quand la base est nulle, très faible
 * ou de signe opposé (cashflow, reste à vivre), l'écart est donné en euros.
 */
export function formatSignedDeltaPercent(current: number, previous: number): string {
  const diff = current - previous;
  if (previous === 0 && current === 0) return "0,0 %";
  const sign = diff >= 0 ? "+" : "-";
  const pct = previous !== 0 ? (diff / Math.abs(previous)) * 100 : Infinity;
  const signFlipped = previous !== 0 && current !== 0 && Math.sign(previous) !== Math.sign(current);
  if (!Number.isFinite(pct) || signFlipped || Math.abs(pct) > MAX_READABLE_DELTA_PERCENT) {
    return `${sign}${formatEuro(Math.abs(diff))}`;
  }
  return `${sign}${formatPercent(Math.abs(pct), 1)}`;
}

function resolveSubscriptionBrand(name: string): { brandKey: string; accentColor: string } {
  const lower = name.toLowerCase();
  if (lower.includes("spotify")) return { brandKey: "spotify", accentColor: "#1DB954" };
  if (lower.includes("apple one")) return { brandKey: "apple-one", accentColor: "#f5f5f5" };
  if (lower.includes("icloud")) return { brandKey: "icloud", accentColor: "#38bdf8" };
  if (lower.includes("basic-fit") || lower.includes("basic fit")) {
    return { brandKey: "basic-fit", accentColor: "#ff6908" };
  }
  if (lower.includes("netflix")) return { brandKey: "netflix", accentColor: "#E50914" };
  if (lower.includes("chatgpt") || lower.includes("openai")) {
    return { brandKey: "chatgpt", accentColor: "#10A37F" };
  }
  if (lower.includes("claude") || lower.includes("anthropic")) {
    return { brandKey: "claude", accentColor: "#f5f5f5" };
  }
  if (lower.includes("google")) return { brandKey: "google", accentColor: "#4285F4" };
  if (lower.includes("disney")) return { brandKey: "disney", accentColor: "#38bdf8" };
  if (lower.includes("canal")) return { brandKey: "canal", accentColor: "#f5f5f5" };
  if (lower.includes("free")) return { brandKey: "free", accentColor: "#ef4444" };
  if (lower.includes("orange") || lower.includes("sosh")) return { brandKey: "orange", accentColor: "#FF7900" };
  if (lower.includes("bouygues")) return { brandKey: "bouygues", accentColor: "#009fe3" };
  if (lower.includes("sfr")) return { brandKey: "sfr", accentColor: "#ef4444" };
  if (lower.includes("deezer")) return { brandKey: "deezer", accentColor: "#A238FF" };
  if (lower.includes("youtube")) return { brandKey: "youtube", accentColor: "#FF0000" };
  if (lower.includes("uber")) return { brandKey: "uber", accentColor: "#f5f5f5" };
  if (lower.includes("amazon")) return { brandKey: "amazon", accentColor: "#FF9900" };
  if (lower.includes("notion")) return { brandKey: "notion", accentColor: "#f5f5f5" };
  if (lower.includes("figma")) return { brandKey: "figma", accentColor: "#F24E1E" };
  if (lower.includes("github")) return { brandKey: "github", accentColor: "#f5f5f5" };
  if (lower.includes("dropbox")) return { brandKey: "dropbox", accentColor: "#0061FF" };
  if (lower.includes("nordvpn")) return { brandKey: "nordvpn", accentColor: "#4687FF" };
  if (lower.includes("twitch")) return { brandKey: "twitch", accentColor: "#9146FF" };
  if (lower.includes("playstation") || lower.includes("ps plus")) return { brandKey: "playstation", accentColor: "#f5f5f5" };
  if (lower.includes("crunchyroll")) return { brandKey: "crunchyroll", accentColor: "#F47521" };
  if (lower.includes("microsoft") || lower.includes("office 365") || lower.includes("xbox")) {
    return { brandKey: "microsoft", accentColor: "#00A4EF" };
  }
  if (lower.includes("adobe")) return { brandKey: "adobe", accentColor: "#FF0000" };
  return { brandKey: lower, accentColor: CATEGORIES.abonnements.color };
}

function formatPaidSubscriptionLabel(dateIso: string): string {
  return `Payé le ${formatDayShort(dateIso)}`;
}

function formatExpectedSubscriptionLabel(dateIso: string): string {
  return `Prévu le ${formatDayShort(dateIso)}`;
}

function buildDailyCashflowHistogram(
  transactions: readonly Transaction[],
  monthKey: MonthKey,
  exclusionRules: readonly string[]
): { histogram: number[]; highlightStart: number; highlightEnd: number } {
  const days = getDaysInMonth(monthKey);
  const dailySpend = new Array<number>(days).fill(0);
  for (const tx of transactions) {
    if ((tx.month || tx.date.slice(0, 7)) !== monthKey) continue;
    if (isTransactionExcluded(tx, exclusionRules)) continue;
    const delta = spendingDelta(tx.amount, resolveTransactionCategoryKey(tx));
    if (delta === 0) continue;
    const d = Number(tx.date.slice(8, 10));
    if (Number.isFinite(d) && d >= 1 && d <= days) {
      dailySpend[d - 1] += delta;
    }
  }
  for (let i = 0; i < days; i++) {
    dailySpend[i] = Math.max(0, dailySpend[i]);
  }
  // Normalise en 36 barres visuelles avec échelle adoucie pour éviter qu'un pic écrase les autres jours
  const bars: number[] = [];
  const totalBars = 36;
  const maxDaySpend = Math.max(...dailySpend, 1);
  for (let i = 0; i < totalBars; i++) {
    const dayIdx = Math.min(days - 1, Math.floor((i / totalBars) * days));
    const amt = dailySpend[dayIdx];
    const ratio = amt > 0 ? Math.pow(amt / maxDaySpend, 0.45) : 0;
    bars.push(Math.round(8 + ratio * 34));
  }
  return {
    histogram: bars,
    highlightStart: 17,
    highlightEnd: 34,
  };
}

function buildDotMatrixFromSeries(values: readonly number[]): {
  dotMatrix: number[];
  highlightStart: number;
  highlightEnd: number;
} {
  const cols = 36;
  if (values.length === 0) {
    return {
      dotMatrix: new Array(cols).fill(2),
      highlightStart: 15,
      highlightEnd: 23,
    };
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(max - min, 1);
  const matrix: number[] = [];
  for (let i = 0; i < cols; i++) {
    const srcIdx = Math.min(
      values.length - 1,
      Math.floor((i / Math.max(cols - 1, 1)) * (values.length - 1))
    );
    const norm = (values[srcIdx] - min) / span;
    matrix.push(Math.max(1, Math.min(5, Math.round(1 + norm * 4))));
  }
  return {
    dotMatrix: matrix,
    highlightStart: 22,
    highlightEnd: 34,
  };
}

const EMPTY_INVESTMENTS_SEED: SeedInvestmentsMonth = {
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

const ENVELOPE_COLORS_DEFAULT: Record<string, string> = {
  pea: "#4566ff",
  "trade-republic": "#a163f0",
};

const ENVELOPE_PALETTE = [
  "#4566ff",
  "#a163f0",
  "#02d05c",
  "#ff9008",
  "#38bdf8",
  "#f43f5e",
  "#eab308",
];

function resolveInvestmentsMonthSeed(
  monthKey: MonthKey,
  investmentsByMonth: Record<MonthKey, SeedInvestmentsMonth> = SEED_INVESTMENTS_BY_MONTH
): SeedInvestmentsMonth {
  if (investmentsByMonth[monthKey]) {
    return investmentsByMonth[monthKey];
  }
  const keys = Object.keys(investmentsByMonth).sort((a, b) => b.localeCompare(a));
  return (keys[0] ? investmentsByMonth[keys[0]] : undefined) ?? EMPTY_INVESTMENTS_SEED;
}

function inferPositionBrandKey(symbol: string, name: string): PositionBrandKey | undefined {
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

function formatEnvelopeDisplay(envelope: InvestmentEnvelope): { slug: string; label: string } {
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

function formatAssetClassDisplay(assetClass: string): string {
  if (assetClass === "Action") return "Actions";
  if (assetClass === "Or & Métaux") return "Or & Matières";
  return assetClass || "Autre";
}

function sampleHistoryPoints<T>(points: readonly T[], maxPoints: number): T[] {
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

function formatUniqueAxisLabels(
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

function buildRealInvestmentsBundle({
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
    { points: number[]; labels: string[]; /** Performance hors versements. */ returnPct?: number }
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

  const yearlyDeltaPct = evolution["1a"].deltaPct;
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
        percent:
          summary.totalCostBasisEur > 0
            ? Math.round(((summary.totalUnrealizedPnlEur / summary.totalCostBasisEur) * 100) * 10) / 10
            : 0,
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
      "1a": toHomeRange(raw1y, 10, "month"),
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

export function computeOperationsMeta({
  transactions,
  settings,
  selectedMonth,
  currentMonthKey,
  referenceDateIso,
}: {
  transactions: readonly Transaction[];
  settings: KronaSettings;
  selectedMonth: MonthKey;
  currentMonthKey: MonthKey;
  referenceDateIso: string;
}): OperationsComputedMeta {
  const current = computeMonthSummary(
    transactions,
    selectedMonth,
    settings,
    currentMonthKey,
    referenceDateIso
  );
  const prevKey = shiftMonthKey(selectedMonth, -1);
  const prev = computeMonthSummary(
    transactions,
    prevKey,
    settings,
    currentMonthKey,
    referenceDateIso
  );

  const monthExpenseOps = transactions.filter((tx) => {
    if ((tx.month || tx.date.slice(0, 7)) !== selectedMonth) return false;
    if (isTransactionExcluded(tx, getEffectiveExclusionRules(settings))) return false;
    return spendingDelta(tx.amount, resolveTransactionCategoryKey(tx)) !== 0;
  });

  const shortM = formatShortMonthLabel(selectedMonth).toLowerCase();
  const sBounds = [
    { label: "S1", start: 1, end: 7 },
    { label: "S2", start: 8, end: 14 },
    { label: "S3", start: 15, end: 21 },
    { label: "S4", start: 22, end: current.daysInMonth },
  ];

  const weeklyExpenses = sBounds.map((b) => {
    const rawAmount = monthExpenseOps.reduce((sum, tx) => {
      const day = Number(tx.date.slice(8, 10));
      if (day < b.start || day > b.end) return sum;
      return sum + spendingDelta(tx.amount, resolveTransactionCategoryKey(tx));
    }, 0);
    return {
      label: b.label,
      rangeLabel: `${b.start} – ${b.end} ${shortM}`,
      amount: round2(Math.max(0, rawAmount)),
    };
  });

  const hasTransactions = transactions.length > 0;

  const dailyBuckets = new Map<number, number>();
  for (let d = 1; d <= current.elapsedDays; d++) {
    dailyBuckets.set(d, 0);
  }
  for (const tx of monthExpenseOps) {
    const d = Number(tx.date.slice(8, 10));
    if (d >= 1 && d <= current.elapsedDays) {
      const delta = spendingDelta(tx.amount, resolveTransactionCategoryKey(tx));
      dailyBuckets.set(d, (dailyBuckets.get(d) ?? 0) + delta);
    }
  }
  const dailySpendSeries = hasTransactions
    ? Array.from(dailyBuckets.entries()).map(([day, amount]) => ({
        day,
        dateIso: `${selectedMonth}-${String(day).padStart(2, "0")}`,
        amount: round2(Math.max(0, amount)),
      }))
    : [];

  const cashflowHistory: Array<{ monthKey: MonthKey; label: string; net: number }> = [];
  if (hasTransactions) {
    for (let offset = -5; offset <= 0; offset++) {
      const mk = shiftMonthKey(selectedMonth, offset);
      const sum = computeMonthSummary(
        transactions,
        mk,
        settings,
        currentMonthKey,
        referenceDateIso
      );
      cashflowHistory.push({
        monthKey: mk,
        label: formatShortMonthLabel(mk),
        net: round2(sum.cashflowNet),
      });
    }
  }

  return {
    daysInMonth: current.daysInMonth,
    elapsedDays: current.elapsedDays,
    isCurrentMonth: current.isCurrentMonth,
    revenusDelta: formatSignedDeltaPercent(current.revenus, prev.revenus),
    depensesDelta: formatSignedDeltaPercent(current.depenses, prev.depenses),
    dailyDelta: formatSignedDeltaPercent(current.dailyAverage, prev.dailyAverage),
    cashflowDelta: formatSignedDeltaPercent(current.cashflowNet, prev.cashflowNet),
    weeklyExpenses: hasTransactions ? weeklyExpenses : [],
    dailySpendSeries,
    cashflowHistory,
  };
}

export function computeHomeData({
  transactions,
  accounts,
  investmentsByMonth = SEED_INVESTMENTS_BY_MONTH,
  realInvestments,
  marketQuotes,
  marketHistories,
  settings,
  selectedMonth,
  currentMonthKey,
  referenceDateIso,
}: {
  transactions: readonly Transaction[];
  accounts: readonly AccountInfo[];
  investmentsByMonth?: Record<MonthKey, SeedInvestmentsMonth>;
  realInvestments?: InvestmentsData;
  marketQuotes?: Record<string, MarketQuote>;
  marketHistories?: Record<string, MarketHistoryPoint[]>;
  settings: KronaSettings;
  selectedMonth: MonthKey;
  currentMonthKey: MonthKey;
  referenceDateIso: string;
}): HomeComputedData {
  const current = computeMonthSummary(
    transactions,
    selectedMonth,
    settings,
    currentMonthKey,
    referenceDateIso
  );
  const prevKey = shiftMonthKey(selectedMonth, -1);
  const prev = computeMonthSummary(
    transactions,
    prevKey,
    settings,
    currentMonthKey,
    referenceDateIso
  );

  const realInvBundle = realInvestments
    ? buildRealInvestmentsBundle({
        realInvestments,
        marketQuotes,
        marketHistories,
        selectedMonth,
        settings,
      })
    : null;

  const investmentsData = realInvBundle
    ? realInvBundle.computed
    : computeInvestmentsData({
        selectedMonth,
        settings,
        investmentsByMonth,
      });

  // Liquidités totales depuis les comptes actifs, ajustées par les flux nets entre selectedMonth et currentMonthKey
  const baseLiquidities = accounts.reduce(
    (sum, acc) => sum + (Number.isFinite(acc.initialBalance) ? acc.initialBalance! : 0),
    0
  );
  let liquiditiesAdjustment = 0;
  if (selectedMonth < currentMonthKey) {
    let cursor = shiftMonthKey(selectedMonth, 1);
    let safety = 0;
    while (cursor <= currentMonthKey && safety < 24) {
      const mSummary = computeMonthSummary(
        transactions,
        cursor,
        settings,
        currentMonthKey,
        referenceDateIso
      );
      liquiditiesAdjustment += mSummary.cashflowNet;
      cursor = shiftMonthKey(cursor, 1);
      safety++;
    }
  }
  const monthLiquidities = round2(baseLiquidities - liquiditiesAdjustment);
  const patrimoineNetValue = round2(monthLiquidities + investmentsData.patrimoineInvesti.value);

  const prevInvestments = realInvestments
    ? investmentsData
    : computeInvestmentsData({
        selectedMonth: prevKey,
        settings,
        investmentsByMonth,
      });
  const prevLiquidities = round2(monthLiquidities - current.cashflowNet);
  const prevPatrimoineNet = round2(prevLiquidities + prevInvestments.patrimoineInvesti.value);

  // Séries Cashflow 6m & 1y dérivées des mêmes transactions
  const buildCashflowSeries = (monthsCount: number): CashflowPoint[] => {
    const pts: CashflowPoint[] = [];
    for (let i = -(monthsCount - 1); i <= 0; i++) {
      const mk = shiftMonthKey(selectedMonth, i);
      const s = computeMonthSummary(
        transactions,
        mk,
        settings,
        currentMonthKey,
        referenceDateIso
      );
      pts.push({
        monthKey: mk,
        month: formatShortMonthLabel(mk),
        fullLabel: formatMonthLabel(mk),
        revenus: s.revenus,
        depenses: s.depenses,
        net: s.cashflowNet,
      });
    }
    return pts;
  };

  const hasTransactions = transactions.length > 0;

  const series1y = hasTransactions ? buildCashflowSeries(12) : [];
  const series6m = hasTransactions ? series1y.slice(-6) : [];
  const savingsSparkline = hasTransactions
    ? series1y.slice(-10).map((p) =>
        p.revenus > 0 ? Math.round(((p.net / p.revenus) * 100) * 10) / 10 : 0
      )
    : [];

  // Segments de dépenses (toutes les catégories dépensières du mois, somme = 100 %)
  const sortedCatEntries = Array.from(current.categoryTotals.entries())
    .filter(([, spent]) => spent > 0)
    .sort((a, b) => b[1] - a[1]);
  const segmentRoundedPcts = roundPercentagesTo100(
    sortedCatEntries.map(([, spent]) => spent),
    0
  );
  const depenseSegments = sortedCatEntries.map(([catKey, spent], idx) => ({
    id: catKey,
    label: CATEGORIES[catKey].label,
    spent,
    sharePct: segmentRoundedPcts[idx] ?? 0,
    color: CATEGORIES[catKey].color,
  }));

  // Options de comptes et Top 4 catégories par compte (part des dépenses du compte sélectionné, somme sur tout le compte = 100%)
  const accountOptions = [
    { key: "all", label: "Tous les comptes" },
    ...accounts.map((acc) => ({
      key: acc.id,
      label: acc.name,
    })),
  ];

  const categoriesByAccount: Record<AccountFilterKey, CategoryUtilizationItem[]> = {};
  for (const opt of accountOptions) {
    const curAccSummary = computeMonthSummary(
      transactions,
      selectedMonth,
      settings,
      currentMonthKey,
      referenceDateIso,
      opt.key
    );
    const prevAccSummary = computeMonthSummary(
      transactions,
      prevKey,
      settings,
      currentMonthKey,
      referenceDateIso,
      opt.key
    );

    const allCatsSorted = Array.from(curAccSummary.categoryTotals.entries())
      .filter(([, spent]) => spent > 0)
      .sort((a, b) => b[1] - a[1]);

    const roundedShares = roundPercentagesTo100(
      allCatsSorted.map(([, spent]) => spent),
      0
    );

    // Trouver la catégorie du Top 4 avec la plus forte hausse M-1 significative pour afficher le badge discret
    const top4 = allCatsSorted.slice(0, 4);
    let topGrowingKey: CategoryKey | null = null;
    let topGrowthPct = 4; // seuil minimum +5% pour éviter le bruit
    for (const [key, spent] of top4) {
      const prevSpent = prevAccSummary.categoryTotals.get(key) ?? 0;
      if (prevSpent > 0) {
        const growth = Math.round(((spent - prevSpent) / prevSpent) * 100);
        if (growth > topGrowthPct) {
          topGrowthPct = growth;
          topGrowingKey = key;
        }
      }
    }

    categoriesByAccount[opt.key] = top4.map(([key, spent], idx) => {
      const meta = CATEGORIES[key];
      return {
        id: key,
        label: meta.label,
        percentage: roundedShares[idx] ?? 0,
        spent,
        color: meta.color,
        textColor: meta.textColor,
        trendDelta:
          key === topGrowingKey && topGrowthPct > 0 ? `${topGrowthPct} %` : undefined,
      };
    });
  }

  // Abonnements détectés dans les opérations du mois + projection des abonnements récurrents des mois précédents
  const subTxList = transactions.filter((tx) => {
    if ((tx.month || tx.date.slice(0, 7)) !== selectedMonth) return false;
    if (tx.amount >= 0 || isTransactionExcluded(tx, getEffectiveExclusionRules(settings))) return false;
    return Boolean(tx.isSubscription);
  });

  const subByName = new Map<string, SubscriptionItem>();
  for (const tx of subTxList) {
    const normKey = normalizeMatch(tx.name);
    if (!subByName.has(normKey)) {
      const { brandKey, accentColor } = resolveSubscriptionBrand(tx.name);
      const billingDay = Math.max(1, Math.min(current.daysInMonth, Number(tx.date.slice(8, 10)) || 1));
      subByName.set(normKey, {
        id: tx.id,
        brandKey,
        name: tx.name,
        nextPayment: formatPaidSubscriptionLabel(tx.date),
        billingDay,
        amount: round2(Math.abs(tx.amount)),
        accentColor,
        isProjected: false,
      });
    }
  }

  const minHistoryMonth = shiftMonthKey(selectedMonth, -2);
  const historicalSubTxs = transactions
    .filter((tx) => {
      const txMonth = tx.month || tx.date.slice(0, 7);
      if (!txMonth || txMonth >= selectedMonth || txMonth < minHistoryMonth) return false;
      if (tx.amount >= 0 || isTransactionExcluded(tx, getEffectiveExclusionRules(settings))) return false;
      return Boolean(tx.isSubscription);
    })
    .sort((a, b) => b.date.localeCompare(a.date));

  for (const tx of historicalSubTxs) {
    const normKey = normalizeMatch(tx.name);
    if (subByName.has(normKey)) continue;
    const billingDay = Math.max(1, Math.min(current.daysInMonth, Number(tx.date.slice(8, 10)) || 1));
    const { brandKey, accentColor } = resolveSubscriptionBrand(tx.name);
    const upcomingDateIso = `${selectedMonth}-${String(billingDay).padStart(2, "0")}`;
    subByName.set(normKey, {
      id: `upcoming-${selectedMonth}-${tx.id}`,
      brandKey,
      name: tx.name,
      nextPayment: formatExpectedSubscriptionLabel(upcomingDateIso),
      billingDay,
      amount: round2(Math.abs(tx.amount)),
      accentColor,
      isProjected: true,
    });
  }

  const subItems = Array.from(subByName.values()).sort((a, b) => a.billingDay - b.billingDay);
  const subTotal = round2(subItems.reduce((sum, s) => sum + s.amount, 0));

  // 4 dernières opérations non exclues du mois
  const latestOps = toOperationItems(
    transactions,
    selectedMonth,
    getEffectiveExclusionRules(settings),
    referenceDateIso
  )
    .filter((op) => !op.isExcluded)
    .slice(0, 4)
    .map((op) => {
      const meta = CATEGORIES[op.categoryKey];
      return {
        id: op.id,
        merchant: op.merchant,
        category: `${meta.label} · ${op.relativeDayLabel}`,
        categoryKey: op.categoryKey,
        date: formatDayShort(op.dateIso),
        amount: op.amount,
        isCredit: op.isCredit,
        accentColor: meta.color,
      };
    });

  // Widget Investissement synchronisé sur la même source que /investments
  const invRangesSource = realInvBundle
    ? realInvBundle.homeRanges
    : resolveInvestmentsMonthSeed(selectedMonth, investmentsByMonth).homeRanges;
  const buildHomeInvSeries = (
    points: readonly number[],
    labels: readonly string[],
    suffix: string,
    returnPct?: number
  ) => {
    const start = points[0] ?? investmentsData.patrimoineInvesti.value;
    const end = points[points.length - 1] ?? investmentsData.patrimoineInvesti.value;
    // Données réelles : performance hors versements ; données de démo : variation simple.
    const pct =
      typeof returnPct === "number"
        ? returnPct
        : start > 0
          ? Math.round(((end - start) / start) * 1000) / 10
          : 0;
    return {
      deltaLabel: `${pct >= 0 ? "+" : "-"}${formatPercent(Math.abs(pct), 1)} ${suffix}`,
      isPositive: pct >= 0,
      points: [...points],
      labels: [...labels],
    };
  };

  const ratioPercent =
    current.revenus > 0 ? Math.round((current.depenses / current.revenus) * 100) : 0;

  const patrimoineDots =
    !hasTransactions && accounts.length === 0 && investmentsData.patrimoineInvesti.value === 0
      ? { dotMatrix: [], highlightStart: 0, highlightEnd: 0 }
      : buildDotMatrixFromSeries(
          (series1y.length > 0 ? series1y : [{ net: 0 }]).map(
            (p) => p.net + investmentsData.patrimoineInvesti.value
          )
        );
  const monthHasOperations = transactions.some((tx) => (tx.date || "").startsWith(selectedMonth));
  const resteHistogram = hasTransactions
    ? buildDailyCashflowHistogram(transactions, selectedMonth, getEffectiveExclusionRules(settings))
    : { histogram: [], highlightStart: 0, highlightEnd: 0 };

  return {
    key: selectedMonth,
    monthLabel: formatMonthLabel(selectedMonth),
    patrimoineNet: {
      value: patrimoineNetValue,
      delta: formatHomeDelta(
        patrimoineNetValue,
        prevPatrimoineNet,
        hasTransactions || accounts.length > 0 || investmentsData.patrimoineInvesti.value > 0
      ),
      subtitle:
        hasTransactions || accounts.length > 0 || investmentsData.patrimoineInvesti.value > 0
          ? "Liquidités + investissements"
          : "Connecte ta banque pour commencer",
      ...patrimoineDots,
    },
    resteAVivre: {
      value: current.resteAVivre,
      remainingFixedCharges: current.remainingFixedCharges,
      delta: formatHomeDelta(current.resteAVivre, prev.resteAVivre, monthHasOperations),
      deltaContext: !monthHasOperations
        ? "Aucune opération ce mois-ci"
        : current.remainingFixedCharges > 0
          ? `après ${Math.round(current.remainingFixedCharges)} € de charges à venir`
          : "sur un mois",
      ...resteHistogram,
    },
    depense: {
      value: current.depenses,
      ratioPercent,
      subtitle: monthHasOperations ? "des revenus dépensés" : "aucune dépense ce mois-ci",
      segments: depenseSegments,
    },
    tauxEpargne: {
      value: current.savingsRate,
      subtitle: monthHasOperations ? "des revenus épargnés" : "aucun revenu ce mois-ci",
      sparkline: savingsSparkline,
    },
    cashflowHeadline: {
      net: current.cashflowNet,
      revenus: current.revenus,
      depenses: current.depenses,
    },
    cashflowSeries: {
      "6m": series6m,
      "1y": series1y,
    },
    accountOptions,
    categoriesByAccount,
    abonnements: {
      totalMonthly: subTotal,
      daysInMonth: current.daysInMonth,
      currentDay: current.isCurrentMonth ? current.elapsedDays : null,
      items: subItems,
    },
    dernieresOperations: latestOps,
    investissement: {
      totalValue: investmentsData.patrimoineInvesti.value,
      ranges: {
        "5j": buildHomeInvSeries(
          invRangesSource["5j"].points,
          invRangesSource["5j"].labels,
          "sur 5 jours",
          (invRangesSource["5j"] as { returnPct?: number }).returnPct
        ),
        "1m": buildHomeInvSeries(
          invRangesSource["1m"].points,
          invRangesSource["1m"].labels,
          "sur 1 mois",
          (invRangesSource["1m"] as { returnPct?: number }).returnPct
        ),
        "1a": buildHomeInvSeries(
          invRangesSource["1a"].points,
          invRangesSource["1a"].labels,
          "sur 1 an",
          (invRangesSource["1a"] as { returnPct?: number }).returnPct
        ),
      },
    },
  };
}
