/** Clés de déduplication : signature, lot d'import, source, priorité, fusion des métadonnées. */
import { cleanMerchantName, normalizeText } from "../categorization";
import { Transaction } from "../types";
import { cleanOpenBankingMerchantLabel } from "./merchantLabels";

/**
 * Signature comptable canonique : `date_signedAmount_normalizedMerchant`.
 */
export function buildDeduplicationSignature(date: string, amount: number, label: string): string {
  const cleaned = cleanOpenBankingMerchantLabel(label, true) || cleanMerchantName(label);
  const slug = normalizeText(cleaned).replace(/[^a-z0-9]/g, "");
  return `${date}_${amount.toFixed(2)}_${slug}`;
}

/**
 * Détecte si un marchand correspond à un abonnement fixe récurrent ou un prélèvement unique par date
 * (ex: Bouygues Telecom, Uber One, Basic Fit, Netflix...).
 */
export function isStrictRecurringSubscription(name: string): boolean {
  const n = normalizeText(name);
  if (n.includes("uber one") || n.includes("uberone")) return true;
  if (n.includes("bouygues")) return true;
  if (n.includes("basic fit") || n.includes("basicfit") || n.includes("basic-fit")) return true;
  if (n.includes("netflix") || n.includes("spotify") || n.includes("deezer")) return true;
  if (
    n.includes("free mobile") ||
    n.includes("sfr fibre") ||
    n.includes("sfr mobile") ||
    n.includes("orange fibre")
  )
    return true;
  if (n.includes("loyer") || n.includes("cotisation") || n.includes("salaire")) return true;
  return false;
}

/**
 * Calcule l'âge/priorité relatif d'une transaction pour arbitrer les doublons.
 * Un score plus faible = prioritaire.
 * - Les transactions avec `entryReference` / `bankTransactionId` priment (clé comptable stable).
 * - Les opérations déjà catégorisées (hors "Autre") priment sur les orphelines.
 * - À qualité égale, la date updatedAt la plus ancienne (ou l'indice d'apparition) prime.
 */
export function getTransactionSortAge(tx: Transaction, originalIndex: number = 0): number {
  const hasEntryRef = Boolean(tx.entryReference || tx.bankTransactionId);
  const hasCategory = Boolean(tx.type && tx.type !== "Autre");
  const baseOffset = (hasEntryRef ? 0 : 2_000_000_000_000) + (hasCategory ? 0 : 1_000_000_000_000);
  const parsedTime = tx.updatedAt ? Date.parse(tx.updatedAt) : 0;
  const timeComponent = !isNaN(parsedTime) && parsedTime > 0 ? parsedTime : originalIndex * 1000;
  return baseOffset + timeComponent;
}

/**
 * Fusionne sans perte les métadonnées utiles d'une copie écartée dans la copie conservée.
 */
export function mergeRichTransactionMetadata(winner: Transaction, other: Transaction): Transaction {
  const merged: Transaction = { ...winner };
  if (merged.type === "Autre" && other.type && other.type !== "Autre") {
    merged.type = other.type;
    merged.isSubscription = other.isSubscription;
    merged.isRecurring = other.isRecurring;
    merged.isInternalTransfer = other.isInternalTransfer;
    merged.excludeFromSpending = other.excludeFromSpending;
    merged.excludeFromIncome = other.excludeFromIncome;
  }
  if (!merged.bankTransactionId && other.bankTransactionId) merged.bankTransactionId = other.bankTransactionId;
  if (!merged.entryReference && other.entryReference) merged.entryReference = other.entryReference;
  if (!merged.bankAccountUid && other.bankAccountUid) merged.bankAccountUid = other.bankAccountUid;
  if (!merged.bankAccountHash && other.bankAccountHash) merged.bankAccountHash = other.bankAccountHash;
  if (!merged.mcc && other.mcc) merged.mcc = other.mcc;
  if (!merged.counterpartyName && other.counterpartyName) merged.counterpartyName = other.counterpartyName;
  if (merged.balanceAfterTransaction === undefined && other.balanceAfterTransaction !== undefined) {
    merged.balanceAfterTransaction = other.balanceAfterTransaction;
  }
  if (!merged.rawLabel && other.rawLabel) {
    merged.rawLabel = other.rawLabel;
  } else if (other.rawLabel && other.rawLabel.length > (merged.rawLabel || "").length) {
    merged.rawLabel = other.rawLabel;
  }
  if (!merged.rawName && other.rawName) {
    merged.rawName = other.rawName;
  }
  return merged;
}

/**
 * Résout la source d'une transaction ("csv", "bank" ou "manual").
 */
export function resolveTransactionSource(tx: Transaction): "csv" | "bank" | "manual" {
  if (tx.source) return tx.source;
  if (typeof tx.id === "string" && (tx.id.startsWith("eb_") || tx.bankAccountUid || tx.bankTransactionId)) {
    return "bank";
  }
  if (typeof tx.id === "string" && /^(bourso|ca|ce|lcl|csv)_/i.test(tx.id)) {
    return "csv";
  }
  return "bank";
}

/**
 * Extrait l'identifiant du lot d'import ou la date d'insertion d'une opération.
 */
export function getImportBatchId(tx: Transaction, index: number = 0): string {
  if (tx.importBatchId && tx.importBatchId.trim().length > 0) {
    return tx.importBatchId.trim();
  }
  if (tx.updatedAt && tx.updatedAt.trim().length > 0) {
    const parsed = Date.parse(tx.updatedAt);
    if (!isNaN(parsed)) {
      // Regroupe les opérations d'une même synchronisation (fenêtre de 5 secondes)
      const windowMs = Math.floor(parsed / 5000) * 5000;
      return new Date(windowMs).toISOString();
    }
    return tx.updatedAt.trim();
  }
  // Pour les données historiques sans métadonnées d'insertion, elles font partie du lot initial
  return "legacy";
}

/**
 * Clé unique de regroupement par lot d'import (source + date d'insertion de la même synchro).
 */
export function getTransactionLotKey(tx: Transaction, index: number = 0): string {
  const source = resolveTransactionSource(tx);
  const batchId = getImportBatchId(tx, index);
  return `${source}_${batchId}`;
}

/**
 * Traduit le type de compte DSP2 (cash_account_type ISO 20022) vers les types de comptes Krona.
 */
export function mapCashAccountType(
  cashAccountType?: string,
  accountName?: string
): "Compte courant" | "Livret d'épargne" | "Carte bancaire" {
  const t = (cashAccountType || "").toUpperCase();
  const n = (accountName || "").toLowerCase();
  if (t === "SVGS" || t === "MOMA" || t === "ONDP" || /livret|bourso\s*\+|epargne|épargne|ldd|lep|pel|cel|csl|savings/.test(n))
    return "Livret d'épargne";
  if (t === "CARD" || /carte|card/.test(n)) return "Carte bancaire";
  return "Compte courant";
}

