import { CATEGORIES, CategoryKey, resolveCategoryKey } from "./categories";
import { aggregateCashflow, classifyCashflowRole, spendingDelta } from "./cashflowRules";
import { findRefundSuggestion, isPeerCreditLabel } from "./refundMatching";
import { formatDayGroupLabel, formatDayShort, formatMonthLabel, formatPercent, formatRelativeDayLabel, formatShortMonthLabel, roundPercentagesTo100 } from "./format";
import type { AccountFilterKey, CashflowPoint, CategoryUtilizationItem, HomeComputedData, MonthKey, OperationItem, OperationsComputedMeta, SubscriptionItem } from "./financeTypes";
import type { MarketHistoryPoint, MarketQuote } from "./investmentCalculations";
import { SEED_INVESTMENTS_BY_MONTH, type SeedInvestmentsMonth } from "./seedData";
import { getEffectiveExclusionRules } from "./settings";
import { cumulativeByDay, resolveSpendingCeiling } from "./spendingPace";
import { buildBalanceTrajectory, projectEndOfMonth } from "./endOfMonthProjection";
import { computeManualSavings } from "./manualSavings";
import type { AccountInfo, InvestmentsData, KronaSettings, OperationOverrideMap, Transaction } from "./types";
import {
  cutMonthToDay,
  formatHomeDelta,
  formatSignedDeltaPercent,
  previousMonthCutoffDay,
} from "./engine/deltas";
import { computeRemainingFixedCharges } from "./engine/fixedCharges";
import { resolveInvestmentsMonthSeed, buildRealInvestmentsBundle, computeInvestmentsData } from "./engine/investmentsEngine";
import { round2, normalizeMatch, getDaysInMonth, shiftMonthKey, isTransactionExcluded, resolveTransactionCategoryKey } from "./engine/shared";
import { buildDailyCashflowHistogram } from "./engine/chartSeries";
import { computeLiquidityBreakdown } from "./liquidity";
export * from "./engine/shared";
export * from "./engine/fixedCharges";
export * from "./engine/deltas";
export * from "./engine/chartSeries";
export * from "./engine/investmentsEngine";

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
  // Dépenses comparées à date : même nombre de jours écoulés des deux côtés.
  const cutoffDay = previousMonthCutoffDay(selectedMonth, currentMonthKey, referenceDateIso);
  const prevToDate = computeMonthSummary(
    cutMonthToDay(transactions, prevKey, cutoffDay),
    prevKey,
    settings,
    currentMonthKey,
    referenceDateIso
  );
  const prevDepensesToDate = prevToDate.depenses;
  const prevDailyToDate =
    cutoffDay !== null ? round2(prevDepensesToDate / cutoffDay) : prev.dailyAverage;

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

  // Rythme de dépenses : cumul jour par jour, mois affiché (jusqu'à aujourd'hui) et mois précédent complet.
  const exclusionRules = getEffectiveExclusionRules(settings);
  const toDayDeltas = (monthKey: MonthKey) =>
    transactions
      .filter((tx) => (tx.month || tx.date.slice(0, 7)) === monthKey && !isTransactionExcluded(tx, exclusionRules))
      .map((tx) => ({
        day: Number(tx.date.slice(8, 10)),
        delta: spendingDelta(tx.amount, resolveTransactionCategoryKey(tx)),
      }))
      .filter((entry) => entry.delta !== 0);
  const spendingPace = {
    current: hasTransactions ? cumulativeByDay(toDayDeltas(selectedMonth), current.elapsedDays) : [],
    previous: hasTransactions ? cumulativeByDay(toDayDeltas(prevKey), getDaysInMonth(prevKey)) : [],
    previousLabel: formatMonthLabel(prevKey),
    ceiling: resolveSpendingCeiling(settings, current.revenus),
  };

  return {
    daysInMonth: current.daysInMonth,
    elapsedDays: current.elapsedDays,
    isCurrentMonth: current.isCurrentMonth,
    spendingPace,
    revenusDelta: formatSignedDeltaPercent(current.revenus, prev.revenus),
    depensesDelta: formatSignedDeltaPercent(current.depenses, prevDepensesToDate),
    dailyDelta: formatSignedDeltaPercent(current.dailyAverage, prevDailyToDate),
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

  // Livrets saisis à la main : solde au jour de référence (mois en cours) ou en fin de mois (mois passé).
  // Un livret déjà relié à la banque sous le même nom n'est pas compté deux fois.
  const bankAccountNames = new Set(accounts.map((acc) => acc.name.trim().toLowerCase()));
  const savingsAccountIds = new Set(
    accounts
      .filter((acc) => acc.type === "Livret d'épargne")
      .flatMap((acc) => [acc.id, acc.bankAccountHash, acc.bankAccountUid])
      .filter((id): id is string => Boolean(id))
  );
  const manualSavingsDate =
    selectedMonth >= currentMonthKey
      ? referenceDateIso.slice(0, 10)
      : `${selectedMonth}-${String(getDaysInMonth(selectedMonth)).padStart(2, "0")}`;
  const manualSavings = computeManualSavings(
    settings.manualSavings.filter((acc) => !bankAccountNames.has(acc.name.trim().toLowerCase())),
    transactions,
    manualSavingsDate,
    savingsAccountIds
  );
  const manualSavingsTotal = round2(manualSavings.reduce((sum, acc) => sum + acc.balance, 0));

  const patrimoineNetValue = round2(
    monthLiquidities + manualSavingsTotal + investmentsData.patrimoineInvesti.value
  );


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

  // Catégories comparées « à date » : même nombre de jours écoulés des deux côtés.
  const cutoffDay = previousMonthCutoffDay(selectedMonth, currentMonthKey, referenceDateIso);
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
    // Mois précédent coupé au même jour (comparaison « à date »).
    const prevAccSummary = computeMonthSummary(
      cutMonthToDay(transactions, prevKey, cutoffDay),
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

    categoriesByAccount[opt.key] = allCatsSorted.map(([key, spent], idx) => {
      const meta = CATEGORIES[key];
      const prevSpent = prevAccSummary.categoryTotals.get(key) ?? 0;
      return {
        id: key,
        label: meta.label,
        percentage: roundedShares[idx] ?? 0,
        spent,
        prevSpent,
        color: meta.color,
        textColor: meta.textColor,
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
        category: `${op.relativeDayLabel} · ${meta.label}`,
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

  // Liquidité du patrimoine : soldes par compte pour le mois en cours ; pour un mois passé,
  // seul le total reconstitué est fiable, donc une seule ligne.
  const isLiveMonth = selectedMonth >= currentMonthKey;
  const bankLines = isLiveMonth
    ? accounts
        .filter((acc) => Number.isFinite(acc.initialBalance))
        .map((acc) => ({
          id: acc.id,
          label: acc.name,
          amount: acc.initialBalance!,
          isSavings: acc.type === "Livret d'épargne",
        }))
    : [{ id: "all", label: "Comptes bancaires", amount: monthLiquidities, isSavings: false }];
  for (const acc of manualSavings) {
    bankLines.push({ id: `manual-${acc.id}`, label: acc.name, amount: acc.balance, isSavings: true });
  }
  const envelopeLines = investmentsData.positions.map((pos) => ({
    slug: pos.envelope,
    label: pos.envelopeLabel,
    value: pos.value,
  }));
  const positionsTotal = envelopeLines.reduce((sum, e) => sum + e.value, 0);
  const investedGap = round2(investmentsData.patrimoineInvesti.value - positionsTotal);
  if (Math.abs(investedGap) >= 1) {
    envelopeLines.push({ slug: "autres", label: "Autres investissements", value: investedGap });
  }
  // L'horloge fiscale du PEA part du premier versement.
  const firstPeaOrderDate =
    realInvestments?.orders
      .filter((o) => o.envelope === "PEA" && o.type === "buy")
      .map((o) => o.date)
      .sort()[0] ?? null;
  const liquidity = computeLiquidityBreakdown({
    bankLines,
    envelopes: envelopeLines,
    peaOpenedAt: realInvestments?.pea?.openedAt || firstPeaOrderDate,
    referenceDateIso,
  });
  const monthHasOperations = transactions.some((tx) => (tx.date || "").startsWith(selectedMonth));
  const resteHistogram = hasTransactions
    ? buildDailyCashflowHistogram(transactions, selectedMonth, getEffectiveExclusionRules(settings))
    : { histogram: [], highlightStart: 0, highlightEnd: 0 };

  // Fin de mois : solde projeté (mois en cours) ou solde reconstitué (mois passé).
  const hasBalance = accounts.some((acc) => Number.isFinite(acc.initialBalance));
  const homeExclusionRules = getEffectiveExclusionRules(settings);
  const dailyNet = new Array<number>(current.daysInMonth).fill(0);
  // Mêmes montants que la courbe : le détail « Mon mois » retombe exactement sur le solde actuel.
  let incomeToDate = 0;
  let spentToDate = 0;
  for (const tx of transactions) {
    if ((tx.month || tx.date.slice(0, 7)) !== selectedMonth) continue;
    if (isTransactionExcluded(tx, homeExclusionRules)) continue;
    const day = Number(tx.date.slice(8, 10));
    if (!(day >= 1 && day <= current.daysInMonth)) continue;
    const categoryKey = resolveTransactionCategoryKey(tx);
    const role = classifyCashflowRole(tx.amount, categoryKey);
    if (role === "income") {
      dailyNet[day - 1] += tx.amount;
      incomeToDate += tx.amount;
    } else {
      const spent = spendingDelta(tx.amount, categoryKey);
      dailyNet[day - 1] -= spent;
      spentToDate += spent;
    }
  }
  const totalFixedCharges = settings.fixedCharges.reduce(
    (sum, charge) => sum + (charge.amount > 0 ? charge.amount : 0),
    0
  );
  const paidFixedCharges = current.isCurrentMonth
    ? Math.max(0, totalFixedCharges - current.remainingFixedCharges)
    : 0;
  const expectedIncome =
    current.isCurrentMonth && current.revenus === 0 && prev.revenus > 0 ? prev.revenus : 0;
  const projection = current.isCurrentMonth
    ? projectEndOfMonth({
        balanceNow: monthLiquidities,
        expectedIncome,
        remainingFixedCharges: current.remainingFixedCharges,
        variableSpentToDate: current.depenses - paidFixedCharges,
        elapsedDays: current.elapsedDays,
        daysInMonth: current.daysInMonth,
      })
    : null;
  const trajectory = buildBalanceTrajectory(
    monthLiquidities,
    dailyNet,
    current.isCurrentMonth ? current.elapsedDays : current.daysInMonth,
    current.daysInMonth,
    projection?.projected ?? null
  );
  // Solde au 1er : solde actuel moins les mouvements du mois (le premier point de la courbe).
  const openingBalance = round2(monthLiquidities - incomeToDate + spentToDate);
  const paidFixedInMonth = Math.min(paidFixedCharges, Math.max(0, spentToDate));
  const finDeMois = {
    hasBalance,
    isCurrentMonth: current.isCurrentMonth,
    value: projection ? projection.projected : monthLiquidities,
    balanceNow: monthLiquidities,
    openingBalance,
    incomeToDate: round2(incomeToDate),
    spentToDate: round2(spentToDate),
    paidFixedCharges: round2(paidFixedInMonth),
    totalFixedCharges: round2(totalFixedCharges),
    /** Budget du mois : solde au 1er + revenus (reçus et attendus) − charges fixes. */
    monthBudget: round2(openingBalance + incomeToDate + expectedIncome - totalFixedCharges),
    expectedIncome: round2(expectedIncome),
    remainingFixedCharges: current.remainingFixedCharges,
    projectedVariable: projection?.projectedVariable ?? 0,
    remainingDays: projection?.remainingDays ?? 0,
    actualSeries: trajectory.actual,
    projectedSeries: trajectory.projected,
  };

  return {
    key: selectedMonth,
    monthLabel: formatMonthLabel(selectedMonth),
    finDeMois,
    patrimoineNet: {
      value: patrimoineNetValue,
      // Pas de variation : le patrimoine précédent serait reconstruit à partir du cashflow,
      // qui ignore l'épargne et les virements internes, donc faux. À réactiver avec un
      // historique réel des soldes.
      delta: "",
      subtitle:
        hasTransactions || accounts.length > 0 || investmentsData.patrimoineInvesti.value > 0
          ? "Liquidités + investissements"
          : "Connecte ta banque pour commencer",
      liquidity,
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
      subtitle: !monthHasOperations
        ? "aucun revenu ce mois-ci"
        : current.isCurrentMonth
          ? "des revenus épargnés à date"
          : "des revenus épargnés",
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
    categoriesComparisonDay: cutoffDay,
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
          (invRangesSource["1a"] as { sinceOpening?: boolean }).sinceOpening
            ? "depuis l'ouverture"
            : "sur 1 an",
          (invRangesSource["1a"] as { returnPct?: number }).returnPct
        ),
      },
    },
  };
}
