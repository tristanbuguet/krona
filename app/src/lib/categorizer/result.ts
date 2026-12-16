/** Résultat de catégorisation et sa fabrique. */
import { CATEGORIES, CategoryKey, OfficialCategory } from "../categories";

export interface CategorizationResult {
  category: OfficialCategory;
  categoryKey: CategoryKey;
  isSubscription: boolean;
  isInternalTransfer: boolean;
  excludeFromSpending?: boolean;
  excludeFromIncome?: boolean;
}

export function makeResult(
  key: CategoryKey,
  opts: {
    isSubscription?: boolean;
    isInternalTransfer?: boolean;
    excludeFromSpending?: boolean;
    excludeFromIncome?: boolean;
  } = {}
): CategorizationResult {
  return {
    category: CATEGORIES[key].label as OfficialCategory,
    categoryKey: key,
    isSubscription: Boolean(opts.isSubscription),
    isInternalTransfer: Boolean(opts.isInternalTransfer),
    excludeFromSpending: opts.excludeFromSpending,
    excludeFromIncome: opts.excludeFromIncome,
  };
}
