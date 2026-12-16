/** Crédits qui ont dérivé entre deux synchros : même opération ou deux opérations ? */
import { normalizeText } from "../categorization";
import { resolveCategoryKey } from "../categories";
import { Transaction } from "../types";
import { getTransactionLotKey } from "./dedupKeys";

export const GENERIC_CREDIT_TOKENS = new Set([
  "virement",
  "vir",
  "sepa",
  "recu",
  "emis",
  "inst",
  "instantane",
  "operation",
  "bancaire",
  "compte",
  "boursobank",
  "boursorama",
  "banque",
  "faveur",
  "votre",
  "client",
  "reference",
  "motif",
]);

export function extractMeaningfulTokens(tx: Transaction): string[] {
  const rawText = `${tx.name || ""} ${tx.counterpartyName || ""} ${tx.rawLabel || tx.rawName || ""}`;
  return normalizeText(rawText)
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !GENERIC_CREDIT_TOKENS.has(w));
}

/**
 * Moyens de paiement entre particuliers et plateformes : partager l'un de ces mots ne prouve
 * pas qu'il s'agit de la même opération (deux amis peuvent rembourser 20 € via Lydia).
 */
export const PAYMENT_RAIL_TOKENS = new Set([
  "lydia",
  "wero",
  "paylib",
  "paypal",
  "revolut",
  "sumeria",
  "vinted",
  "leboncoin",
  "sepa",
]);

export function normalizeCounterparty(tx: Transaction): string {
  return normalizeText(tx.counterpartyName || "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isGenericCreditLabel(tx: Transaction): boolean {
  return extractMeaningfulTokens(tx).length === 0;
}

/**
 * Détermine si deux opérations créditrices (>= 10 €) à ±2 jours du même montant exact en centimes
 * représentent la même opération ayant dérivé de date ou de libellé entre deux synchronisations.
 */
export function areLikelyDriftedCreditDuplicates(a: Transaction, b: Transaction): boolean {
  if (!a || !b) return false;
  if (a.amount <= 0 || b.amount <= 0) return false;
  if (Math.abs(a.amount) < 10) return false;
  if (Math.round(a.amount * 100) !== Math.round(b.amount * 100)) return false;

  // Même sous-compte permanent si les deux hashes sont connus
  if (a.bankAccountHash && b.bankAccountHash && a.bankAccountHash !== b.bankAccountHash) {
    return false;
  }

  const timeA = Date.parse(a.date);
  const timeB = Date.parse(b.date);
  if (isNaN(timeA) || isNaN(timeB) || Math.abs(timeA - timeB) > 2 * 24 * 60 * 60 * 1000) {
    return false;
  }

  // Deux références bancaires distinctes dans le même lot d'import = deux opérations réelles
  const refA = (a.entryReference || a.bankTransactionId || "").trim();
  const refB = (b.entryReference || b.bankTransactionId || "").trim();
  if (refA && refB) {
    if (refA === refB) return true;
    const lotA = getTransactionLotKey(a);
    const lotB = getTransactionLotKey(b);
    if (lotA === lotB) return false;
  }

  // Si les deux ont des lots identiques sans preuve d'identité, ne pas fusionner aveuglément deux vrais virements du même lot
  if (getTransactionLotKey(a) === getTransactionLotKey(b) && !refA && !refB) {
    return false;
  }

  // Deux contreparties connues et différentes : deux personnes, deux opérations.
  const counterA = normalizeCounterparty(a);
  const counterB = normalizeCounterparty(b);
  if (counterA && counterB && counterA !== counterB) return false;

  const tokensA = extractMeaningfulTokens(a);
  const tokensB = new Set(extractMeaningfulTokens(b));
  const sharedToken = tokensA.some((t) => tokensB.has(t) && !PAYMENT_RAIL_TOKENS.has(t));
  const eitherGeneric = isGenericCreditLabel(a) || isGenericCreditLabel(b);
  // Seuls les revenus réguliers (salaires) : deux ventes Vinted de même montant restent distinctes.
  const bothIncomeCat = resolveCategoryKey(a.type) === "revenus" && resolveCategoryKey(b.type) === "revenus";

  return sharedToken || eitherGeneric || bothIncomeCat;
}
