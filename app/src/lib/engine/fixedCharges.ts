/** Charges fixes : détection des charges déjà prélevées dans le mois. */
import type { KronaSettings, Transaction } from "../types";
import { round2, normalizeMatch, isTransactionExcluded } from "./shared";

export const FIXED_CHARGE_SYNONYMS: Record<string, string[]> = {
  loyer: ["loyer", "bail", "foncier", "habitation"],
  assurance: ["assurance", "axa", "maif", "macif", "allianz", "gmf", "matmut", "mutuelle"],
  emprunt: ["emprunt", "credit immobilier", "pret immobilier", "echeance pret", "mensualite"],
  internet: ["internet", "fibre", "freebox", "livebox", "sfr", "bouygues telecom", "sosh", "red by sfr"],
  electricite: ["electricite", "edf", "engie", "totalenergies", "gaz"],
};

/** Mots trop génériques pour prouver à eux seuls qu'une charge est payée. */
export const FIXED_CHARGE_STOPWORDS = new Set([
  "les", "des", "une", "pour", "mon", "mes", "son", "ses", "avec", "sur", "par",
  "charge", "charges", "fixe", "fixes", "mensuel", "mensuelle", "paiement", "prelevement",
  "virement", "agence", "frais", "compte", "facture", "abonnement",
]);

/** Écart de montant toléré entre la charge déclarée et le débit (variations de facture). */
export function fixedChargeAmountMatches(chargeAmount: number, debitAmount: number): boolean {
  const debit = Math.abs(debitAmount);
  const tolerance = Math.max(5, chargeAmount * 0.2);
  return Math.abs(debit - chargeAmount) <= tolerance;
}

export function toWordHaystack(value: string): string {
  return ` ${normalizeMatch(value).replace(/[^a-z0-9+]+/g, " ").replace(/\s+/g, " ").trim()} `;
}

/**
 * Une charge fixe est considérée payée si un débit du mois porte un de ses mots-clés
 * (mot entier, jamais une sous-chaîne) ET un montant proche du montant déclaré.
 * Chaque débit ne peut solder qu'une seule charge.
 */
export function findFixedChargePayment(
  charge: { label: string; amount: number },
  monthDebits: readonly Transaction[],
  usedIds: Set<string>
): Transaction | null {
  const normCharge = toWordHaystack(charge.label).trim();
  if (!normCharge) return null;

  const keywords = new Set<string>([normCharge]);
  for (const token of normCharge.split(" ")) {
    if (token.length >= 3 && !FIXED_CHARGE_STOPWORDS.has(token)) keywords.add(token);
  }
  for (const [stem, aliases] of Object.entries(FIXED_CHARGE_SYNONYMS)) {
    if (normCharge.includes(stem)) {
      for (const alias of aliases) keywords.add(alias);
    }
  }

  for (const tx of monthDebits) {
    if (usedIds.has(tx.id)) continue;
    if (!fixedChargeAmountMatches(charge.amount, tx.amount)) continue;
    const haystack = toWordHaystack(`${tx.name} ${tx.rawName || ""} ${tx.rawLabel || ""}`);
    for (const kw of keywords) {
      if (haystack.includes(` ${kw} `)) return tx;
    }
  }
  return null;
}

export function computeRemainingFixedCharges(
  monthTransactions: readonly Transaction[],
  settings: KronaSettings,
  isCurrentMonth: boolean,
  exclusionRules: readonly string[]
): number {
  if (!isCurrentMonth || monthTransactions.length === 0 || settings.fixedCharges.length === 0) {
    return 0;
  }
  const activeDebits = monthTransactions.filter(
    (tx) => tx.amount < 0 && !isTransactionExcluded(tx, exclusionRules)
  );

  let remaining = 0;
  const usedIds = new Set<string>();
  for (const charge of settings.fixedCharges) {
    if (charge.amount <= 0) continue;
    const payment = findFixedChargePayment(charge, activeDebits, usedIds);
    if (payment) {
      usedIds.add(payment.id);
    } else {
      remaining += charge.amount;
    }
  }
  return round2(remaining);
}
