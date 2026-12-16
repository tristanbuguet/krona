import { isIncomeCategory, type CategoryKey } from "./categories";

/**
 * Rôle d'une opération dans le cashflow (source unique pour le moteur et les vues) :
 * - `income`  : opération dans une catégorie de revenu (Revenus, annexes, exceptionnels). Un débit en Revenus (reprise de salaire) réduit les revenus.
 * - `expense` : débit dans une catégorie de dépense.
 * - `offset`  : crédit dans une catégorie de dépense (avoir commerçant, remboursement santé,
 *               remboursement d'un proche) : réduit la dépense de cette catégorie.
 * - `neutral` : crédit non qualifié (« Autre ») : ni revenu, ni réduction de dépense,
 *               tant qu'il n'a pas été reclassé.
 */
export type CashflowRole = "income" | "expense" | "offset" | "neutral";

export function classifyCashflowRole(amount: number, categoryKey: CategoryKey): CashflowRole {
  if (!Number.isFinite(amount) || amount === 0) return "neutral";
  if (isIncomeCategory(categoryKey)) return "income";
  if (amount < 0) return "expense";
  return categoryKey === "autre" ? "neutral" : "offset";
}

/**
 * Contribution signée d'une opération aux dépenses : positive pour une dépense,
 * négative pour un avoir / remboursement, nulle pour un revenu ou un crédit neutre.
 */
export function spendingDelta(amount: number, categoryKey: CategoryKey): number {
  const role = classifyCashflowRole(amount, categoryKey);
  if (role === "expense") return Math.abs(amount);
  if (role === "offset") return -amount;
  return 0;
}

export interface CashflowAggregate {
  revenus: number;
  /** Somme des catégories (chacune bornée à 0) : toujours égale au total affiché par catégorie. */
  depenses: number;
  categoryTotals: Map<CategoryKey, number>;
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

/**
 * Agrège revenus et dépenses par catégorie. Un remboursement supérieur à la dépense
 * d'une catégorie ramène cette catégorie à 0 sans déborder sur les autres.
 */
export function aggregateCashflow(
  items: Iterable<{ amount: number; categoryKey: CategoryKey }>
): CashflowAggregate {
  let revenus = 0;
  const rawTotals = new Map<CategoryKey, number>();

  for (const { amount, categoryKey } of items) {
    const role = classifyCashflowRole(amount, categoryKey);
    if (role === "income") {
      revenus += amount;
    } else if (role === "expense" || role === "offset") {
      rawTotals.set(categoryKey, (rawTotals.get(categoryKey) ?? 0) + spendingDelta(amount, categoryKey));
    }
  }

  const categoryTotals = new Map<CategoryKey, number>();
  let depenses = 0;
  for (const [key, raw] of rawTotals.entries()) {
    const clamped = round2(Math.max(0, raw));
    if (clamped > 0) {
      categoryTotals.set(key, clamped);
      depenses += clamped;
    }
  }

  return {
    revenus: round2(Math.max(0, revenus)),
    depenses: round2(depenses),
    categoryTotals,
  };
}
