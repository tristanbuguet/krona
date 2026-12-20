import type { LiquidityBreakdown } from "./liquidity";
import type { CategoryKey } from "./categories";
import type { RefundSuggestion } from "./refundMatching";

export type MonthKey = string; // ISO YYYY-MM (ex. "2026-04")
export type AccountFilterKey = string; // "all" | accountId
export type CashflowRangeKey = "6m" | "1y";
export type InvestmentRangeKey = "5j" | "1m" | "1a";
export type PortfolioRangeKey = "1m" | "6m" | "1a" | "max";
export type EnvelopeFilterKey = "all" | (string & {});
export type AllocationViewKey = "envelopes" | "assets";
export type SubscriptionBrandKey = "spotify" | "apple-one" | "icloud" | "basic-fit" | (string & {});
export type PositionBrandKey = "amundi" | "apple" | "microsoft" | "lvmh" | "nvidia" | (string & {});

export interface MonthOption {
  key: MonthKey;
  label: string;
  pill: string;
  shortLabel: string;
}

export interface AccountFilterOption {
  key: AccountFilterKey;
  label: string;
}

export interface OperationItem {
  id: string;
  merchant: string;
  categoryKey: CategoryKey;
  dateIso: string;
  dateGroupLabel: string;
  relativeDayLabel: string;
  month: MonthKey;
  amount: number;
  isCredit?: boolean;
  isExcluded?: boolean;
  isSubscription?: boolean;
  accountId: string;
  accountLabel: string;
  /** Crédit non qualifié (« Autre ») : neutre dans les totaux tant qu'il n'est pas classé. */
  needsReview?: boolean;
  /** Dépense d'origine proposée pour un remboursement reçu d'un proche. */
  refundSuggestion?: RefundSuggestion;
}

export interface CategoryUtilizationItem {
  id: CategoryKey;
  label: string;
  percentage: number;
  spent: number;
  color: string;
  textColor: string;
  /** Dépense du mois précédent sur la même catégorie, coupée au même jour pour le mois en cours. */
  prevSpent: number;
}

export interface SubscriptionItem {
  id: string;
  brandKey: SubscriptionBrandKey;
  name: string;
  nextPayment: string;
  billingDay: number;
  amount: number;
  accentColor: string;
  isProjected?: boolean;
}

export interface RecentOperationItem {
  id: string;
  merchant: string;
  category: string;
  categoryKey: CategoryKey;
  date: string;
  amount: number;
  isCredit?: boolean;
  accentColor: string;
}

export interface CashflowPoint {
  monthKey: MonthKey;
  month: string;
  fullLabel: string;
  revenus: number;
  depenses: number;
  net: number;
}

export interface InvestmentSeries {
  deltaLabel: string;
  isPositive: boolean;
  points: number[];
  labels: string[];
}

export interface WeeklyExpensePoint {
  label: string;
  rangeLabel: string;
  amount: number;
}

export interface PositionItem {
  id: string;
  symbol?: string;
  name: string;
  ticker: string;
  brandKey?: PositionBrandKey;
  envelope: string;
  envelopeLabel: string;
  assetClass: string;
  value: number;
  invested: number;
  gainPct: number;
  accentColor?: string;
  sparkline: number[];
}

export interface EnvelopeSummaryItem {
  id: string;
  label: string;
  amount: number;
  sharePct: number;
  color: string;
}

export interface PortfolioEvolutionPoint {
  label: string;
  fullLabel: string;
  value: number;
  invested: number;
}

export interface PortfolioRangeSeries {
  subtitle: string;
  deltaPct: number;
  points: PortfolioEvolutionPoint[];
}

export interface DcaMonthItem {
  monthKey: MonthKey;
  month: string;
  fullLabel: string;
  planned: number;
  /** Versements programmés (DCA) du mois. */
  invested: number;
  /** Achats ponctuels du mois (apport initial, renforcement), hors suivi DCA. */
  oneOff?: number;
}

export interface PortfolioNewsItem {
  id: string;
  title: string;
  source: string;
  sourceUrl?: string;
  publishedAt: string;
  tickerTag: string;
  accentColor: string;
  url: string;
}

export interface LatentGainPoint {
  month: string;
  value: number;
}

export interface PerfPoint30d {
  dateLabel: string;
  value: number;
  deltaAmount: number;
}

export interface HomeComputedData {
  key: MonthKey;
  monthLabel: string;
  patrimoineNet: {
    value: number;
    delta: string;
    subtitle: string;
    liquidity: LiquidityBreakdown;
  };
  resteAVivre: {
    value: number;
    remainingFixedCharges: number;
    delta: string;
    deltaContext: string;
    histogram: number[];
    highlightStart: number;
    highlightEnd: number;
  };
  depense: {
    value: number;
    ratioPercent: number;
    subtitle: string;
    segments: Array<{
      id: CategoryKey;
      label: string;
      spent: number;
      sharePct: number;
      color: string;
    }>;
  };
  tauxEpargne: {
    value: number;
    subtitle: string;
    sparkline: number[];
  };
  /** Solde projeté au dernier jour du mois (mois en cours) ou solde reconstitué (mois passé). */
  finDeMois: {
    hasBalance: boolean;
    isCurrentMonth: boolean;
    value: number;
    balanceNow: number;
    /** Solde au 1er du mois, avant tout mouvement. */
    openingBalance: number;
    /** Revenus reçus depuis le 1er. */
    incomeToDate: number;
    /** Dépenses nettes depuis le 1er (charges fixes comprises). */
    spentToDate: number;
    /** Part des dépenses déjà passée en charges fixes. */
    paidFixedCharges: number;
    totalFixedCharges: number;
    /** Solde au 1er + revenus (reçus et attendus) − charges fixes du mois. */
    monthBudget: number;
    expectedIncome: number;
    remainingFixedCharges: number;
    projectedVariable: number;
    remainingDays: number;
    /** Solde réel jour par jour jusqu'à aujourd'hui. */
    actualSeries: number[];
    /** Droite d'aujourd'hui jusqu'à la projection (vide pour un mois passé). */
    projectedSeries: number[];
  };
  cashflowHeadline: {
    net: number;
    revenus: number;
    depenses: number;
  };
  cashflowSeries: Record<CashflowRangeKey, CashflowPoint[]>;
  accountOptions: AccountFilterOption[];
  categoriesByAccount: Record<AccountFilterKey, CategoryUtilizationItem[]>;
  /** Jour auquel le mois précédent est coupé pour comparer les catégories (null : mois entier). */
  categoriesComparisonDay: number | null;
  abonnements: {
    totalMonthly: number;
    daysInMonth: number;
    currentDay: number | null;
    items: SubscriptionItem[];
  };
  dernieresOperations: RecentOperationItem[];
  investissement: {
    totalValue: number;
    ranges: Record<InvestmentRangeKey, InvestmentSeries>;
  };
}

export interface OperationsComputedMeta {
  daysInMonth: number;
  elapsedDays: number;
  isCurrentMonth: boolean;
  revenusDelta: string;
  depensesDelta: string;
  dailyDelta: string;
  cashflowDelta: string;
  weeklyExpenses: WeeklyExpensePoint[];
  dailySpendSeries: Array<{ day: number; dateIso: string; amount: number }>;
  cashflowHistory: Array<{ monthKey: MonthKey; label: string; net: number }>;
  /** Dépenses cumulées par jour : mois affiché (jusqu'à aujourd'hui) et mois précédent complet. */
  spendingPace: {
    current: number[];
    previous: number[];
    previousLabel: string;
    ceiling: number | null;
  };
}

export interface InvestmentsComputedData {
  key: MonthKey;
  monthLabel: string;
  patrimoineInvesti: {
    value: number;
    yearlyDelta: string;
  };
  plusValueLatente: {
    value: number;
    percent: number;
    history: LatentGainPoint[];
  };
  capitalInvesti: {
    value: number;
    monthsCount: number;
    dotMatrix: number[];
    highlightStart: number;
    highlightEnd: number;
  };
  performance30j: {
    percent: number;
    amountDelta: number;
    sparkline: PerfPoint30d[];
  };
  evolution: Record<PortfolioRangeKey, PortfolioRangeSeries>;
  positions: PositionItem[];
  envelopes: EnvelopeSummaryItem[];
  envelopeOptions: Array<{ key: EnvelopeFilterKey; label: string }>;
  dca: {
    monthLabel: string;
    planned: number;
    invested: number;
    /** Achats ponctuels du mois en cours, hors suivi DCA. */
    oneOffInvested?: number;
    history: DcaMonthItem[];
  };
  newsSets: PortfolioNewsItem[][];
  updatedLabel: string;
}
