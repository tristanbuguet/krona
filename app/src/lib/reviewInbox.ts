/**
 * Boîte « À classer » : les opérations que Krona n'a pas su ranger, sur les derniers mois.
 * - dépense en « Autre » (comptée, mais dans aucune vraie catégorie) ;
 * - crédit non qualifié (neutre dans les totaux tant qu'il n'est pas classé).
 * Les virements internes et opérations exclues n'y figurent pas.
 */
import type { MonthKey, OperationItem } from "./financeTypes";
import type { Transaction } from "./types";
import { toOperationItems } from "./financialEngine";
import { shiftMonthKey } from "./engine/shared";
import { isIncomeCategory, type CategoryKey } from "./categories";

export type ReviewReason = "expense-other" | "credit" | "refund";

export interface ReviewItem {
  operation: OperationItem;
  reason: ReviewReason;
}

/**
 * Portée d'un classement manuel, la même partout (fenêtre d'édition, liste « À classer »).
 * Crédit « À classer » rangé hors revenu (ex. remboursement de Marc pour un resto) :
 * cette opération seulement, sans règle apprise pour ses futurs virements.
 * Sinon (dépense, ou crédit classé en revenu comme un employeur) : propagé au marchand et appris.
 */
export function classificationScope(
  op: Pick<OperationItem, "needsReview">,
  categoryKey: CategoryKey
): "single" | "merchant" {
  return op.needsReview && !isIncomeCategory(categoryKey) ? "single" : "merchant";
}

export function reviewReason(op: OperationItem): ReviewReason | null {
  if (op.isExcluded) return null;
  if (op.needsReview) return op.refundSuggestion ? "refund" : "credit";
  if (op.amount < 0 && op.categoryKey === "autre") return "expense-other";
  return null;
}

export function buildReviewInbox(
  transactions: readonly Transaction[],
  exclusionRules: readonly string[],
  currentMonthKey: MonthKey,
  referenceDateIso: string,
  monthsBack = 3
): ReviewItem[] {
  const items: ReviewItem[] = [];
  for (let i = 0; i < monthsBack; i++) {
    const month = shiftMonthKey(currentMonthKey, -i);
    for (const op of toOperationItems(transactions, month, exclusionRules, referenceDateIso)) {
      const reason = reviewReason(op);
      if (reason) items.push({ operation: op, reason });
    }
  }
  return items.sort((a, b) => b.operation.dateIso.localeCompare(a.operation.dateIso));
}
