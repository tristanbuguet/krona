import type { KronaSettings } from "./settings";

/**
 * Plafond de dépenses du mois, selon les paramètres : un pourcentage des revenus du mois
 * ou un montant fixe. `null` si on ne peut pas le calculer (aucun revenu en mode pourcentage).
 */
export function resolveSpendingCeiling(
  settings: Pick<KronaSettings, "spendingCeilingMode" | "spendingCeilingPercent" | "spendingCeilingAmount">,
  monthlyIncome: number
): number | null {
  if (settings.spendingCeilingMode === "fixed") {
    return settings.spendingCeilingAmount > 0 ? settings.spendingCeilingAmount : null;
  }
  if (!(monthlyIncome > 0) || !(settings.spendingCeilingPercent > 0)) return null;
  return Math.round(monthlyIncome * settings.spendingCeilingPercent) / 100;
}

/** Cumul jour par jour (jours 1..days) à partir des variations de dépense de chaque jour. */
export function cumulativeByDay(
  entries: readonly { day: number; delta: number }[],
  days: number
): number[] {
  const daily = new Array<number>(Math.max(0, days)).fill(0);
  for (const { day, delta } of entries) {
    if (day >= 1 && day <= days) daily[day - 1] += delta;
  }
  const result: number[] = [];
  let running = 0;
  for (const value of daily) {
    running += value;
    result.push(Math.round(Math.max(0, running) * 100) / 100);
  }
  return result;
}

export type SpendingPaceState = "under" | "ahead" | "over";

export interface SpendingPace {
  ceiling: number;
  /** Part du plafond consommée (peut dépasser 100). */
  usedPct: number;
  /** Part du mois écoulée : repère du rythme normal (100 pour un mois terminé). */
  expectedPct: number;
  /** Dépense « normale » à date si on répartit le plafond uniformément sur le mois. */
  expectedAmount: number;
  state: SpendingPaceState;
}

/**
 * Situe la dépense du mois par rapport au plafond et au rythme normal.
 * Tolérance de 5 points avant de dire « plus vite que d'habitude ».
 */
export function computeSpendingPace(
  spent: number,
  ceiling: number | null,
  elapsedDays: number,
  daysInMonth: number
): SpendingPace | null {
  if (ceiling === null || !(ceiling > 0) || !(daysInMonth > 0)) return null;
  const expectedPct = Math.min(100, Math.max(0, (elapsedDays / daysInMonth) * 100));
  const usedPct = (Math.max(0, spent) / ceiling) * 100;
  const state: SpendingPaceState =
    usedPct > 100 ? "over" : usedPct > expectedPct + 5 ? "ahead" : "under";
  return {
    ceiling,
    usedPct,
    expectedPct,
    expectedAmount: Math.round(ceiling * expectedPct) / 100,
    state,
  };
}
