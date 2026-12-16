import { isIncomeCategory, resolveCategoryKey, type CategoryKey } from "./categories";
import type { Transaction } from "./types";

/**
 * Rapprochement des remboursements reçus de proches (Lydia, Wero, virement reçu…).
 * Krona ne rattache jamais seul : il propose la dépense d'origine probable, l'utilisateur valide.
 * Tant qu'il n'est pas rattaché, le crédit reste « À classer » (neutre dans les totaux).
 */

export type RefundSuggestionReason = "avance" | "partage" | "recent";

export interface RefundSuggestion {
  /** Dépense d'origine proposée. */
  transactionId: string;
  merchant: string;
  /** Catégorie à appliquer au crédit pour qu'il réduise la bonne dépense. */
  categoryKey: CategoryKey;
  dateIso: string;
  /** Montant (positif) de la dépense d'origine. */
  expenseAmount: number;
  reason: RefundSuggestionReason;
}

const PEER_CREDIT_RX =
  /\b(lydia|wero|paylib|paypal|vir inst|vir sepa|virement de|vir de|virement recu|virement instantane|remboursement|rembt)\b/;

const GENERIC_TOKENS = new Set([
  "vir", "virement", "inst", "instantane", "sepa", "recu", "lydia", "wero", "paylib", "paypal",
  "remboursement", "rembt", "pour", "from", "des", "les", "par", "avec", "motif", "ref",
  "reference", "boursobank", "boursorama", "europe", "france", "mme", "mlle",
]);

/** Catégories où une dépense est typiquement partagée puis remboursée par un proche. */
const SHAREABLE_CATEGORIES = new Set<CategoryKey>([
  "restaurants", "loisirs", "courses", "transports", "shopping", "sante",
]);

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_LOOKBACK_DAYS = 30;
const RECENT_LOOKBACK_DAYS = 14;

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function labelOf(tx: Pick<Transaction, "name" | "rawLabel" | "rawName" | "counterpartyName">): string {
  return normalize(`${tx.name || ""} ${tx.rawLabel || tx.rawName || ""} ${tx.counterpartyName || ""}`);
}

function personTokens(tx: Transaction): Set<string> {
  return new Set(
    labelOf(tx)
      .split(" ")
      .filter((w) => w.length >= 3 && !/^\d+$/.test(w) && !GENERIC_TOKENS.has(w))
  );
}

function categoryOf(tx: Transaction): CategoryKey {
  return tx.categoryKey ?? resolveCategoryKey(tx.type);
}

/** Crédit qui ressemble à un remboursement de proche (paiement entre particuliers ou « remboursement »). */
export function isPeerCreditLabel(tx: Transaction): boolean {
  return tx.amount > 0 && PEER_CREDIT_RX.test(labelOf(tx));
}

function isSharedFraction(credit: number, expense: number): boolean {
  for (let parts = 2; parts <= 8; parts++) {
    const share = expense / parts;
    if (Math.abs(share - credit) <= Math.max(0.5, share * 0.02)) return true;
  }
  return false;
}

/**
 * Propose la dépense d'origine d'un remboursement reçu, par ordre de confiance :
 * 1. « avance » : un virement envoyé à la même personne (catégorie Proches) — les deux se compensent ;
 * 2. « partage » : une dépense dont le crédit est une part exacte (1/2, 1/3…) ;
 * 3. « recent » : la dépense partageable la plus récente, supérieure au crédit, sur 14 jours.
 */
export function findRefundSuggestion(
  credit: Transaction,
  transactions: readonly Transaction[],
  isExcluded: (tx: Transaction) => boolean = () => false
): RefundSuggestion | null {
  if (!(credit.amount > 0)) return null;
  const creditTime = Date.parse(credit.date);
  if (Number.isNaN(creditTime)) return null;

  const candidates = transactions
    .filter((tx) => {
      if (tx.id === credit.id || !(tx.amount < 0)) return false;
      const t = Date.parse(tx.date);
      if (Number.isNaN(t)) return false;
      const ageDays = (creditTime - t) / DAY_MS;
      if (ageDays < -1 || ageDays > MAX_LOOKBACK_DAYS) return false;
      if (Math.abs(tx.amount) + 0.005 < credit.amount) return false;
      if (isIncomeCategory(categoryOf(tx))) return false;
      return !isExcluded(tx);
    })
    .sort((a, b) => b.date.localeCompare(a.date));

  const toSuggestion = (tx: Transaction, reason: RefundSuggestionReason): RefundSuggestion => ({
    transactionId: tx.id,
    merchant: tx.name,
    categoryKey: categoryOf(tx),
    dateIso: tx.date,
    expenseAmount: Math.round(Math.abs(tx.amount) * 100) / 100,
    reason,
  });

  const creditTokens = personTokens(credit);
  if (creditTokens.size > 0) {
    const advance = candidates.find(
      (tx) =>
        categoryOf(tx) === "remboursements" &&
        [...personTokens(tx)].some((token) => creditTokens.has(token))
    );
    if (advance) return toSuggestion(advance, "avance");
  }

  const shareable = candidates.filter((tx) => SHAREABLE_CATEGORIES.has(categoryOf(tx)));

  const shared = shareable.find((tx) => isSharedFraction(credit.amount, Math.abs(tx.amount)));
  if (shared) return toSuggestion(shared, "partage");

  const recent = shareable.find(
    (tx) =>
      (creditTime - Date.parse(tx.date)) / DAY_MS <= RECENT_LOOKBACK_DAYS &&
      Math.abs(tx.amount) > credit.amount
  );
  return recent ? toSuggestion(recent, "recent") : null;
}
