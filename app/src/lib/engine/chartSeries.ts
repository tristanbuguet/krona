/** Séries des micro-graphiques (histogramme du mois, matrice de points). */
import { spendingDelta } from "../cashflowRules";
import type { MonthKey } from "../financeTypes";
import type { Transaction } from "../types";
import { getDaysInMonth, isTransactionExcluded, resolveTransactionCategoryKey } from "./shared";

export function buildDailyCashflowHistogram(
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

export function buildDotMatrixFromSeries(values: readonly number[]): {
  dotMatrix: number[];
  highlightStart: number;
  highlightEnd: number;
} {
  // 24 colonnes de 1 à 4 points de 5 px : même hauteur que la grille du patrimoine net.
  const cols = 24;
  if (values.length === 0) {
    return {
      dotMatrix: new Array(cols).fill(2),
      highlightStart: 10,
      highlightEnd: 15,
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
    matrix.push(Math.max(1, Math.min(4, Math.round(1 + norm * 3))));
  }
  return {
    dotMatrix: matrix,
    highlightStart: 15,
    highlightEnd: 23,
  };
}
