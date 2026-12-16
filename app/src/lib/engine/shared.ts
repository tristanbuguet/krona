/** Utilitaires communs du moteur : arrondis, normalisation, mois et exclusions. */
import { CATEGORIES, CategoryKey, resolveCategoryKey } from "../categories";
import { formatMonthLabel, formatShortMonthLabel } from "../format";
import type { MonthKey, MonthOption } from "../financeTypes";
import { type Transaction, isInternalTransferTransaction } from "../types";

export function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

export function normalizeMatch(value: string): string {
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
