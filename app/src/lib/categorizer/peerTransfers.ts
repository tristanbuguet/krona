/** Virements sortants vers des proches (personnes physiques). */
import { matchesOwnerName } from "../ownerNames";
import { normalizeText, cleanMerchantName } from "./text";

export const PEER_TRANSFER_INTERNAL_KEYWORDS_RX =
  /\b(livret|ldds|pea|epargne|virement\s+interne|transfert\s+interne|comptes?\s+a\s+comptes?|mouvements?\s+internes?|regularisation|ajustement)\b|bourso\+/i;

export const PEER_TRANSFER_ENTITY_BLOCKLIST_RX =
  /\b(sarl|sas|sasu|eurl|sci|scp|association|asso|syndic|copropriete|copro|edf|engie|veolia|suez|impots|tresor|dgfip|caf|urssaf|ameli|cpam|mutuelle|assurance|loyer|bailleur|agence|immobilier|foncia|nexity|citya|orange|free|sfr|bouygues|amazon|paypal|stripe|boursorama|boursobank|revolut|trade\s*republic|bnp|credit\s+agricole|societe\s+generale|caisse\s+d\s*epargne|lcl|banque|poste|sncf|ratp|uber|carrefour|leclerc|auchan|monoprix|franprix|picard)\b/i;

export const PEER_TRANSFER_PREFIX_RX =
  /^(?:vir(?:ement)?\s+(?:sepa\s+)?(?:inst(?:antane)?|emis|vers|pour)|vir(?:ement)?\s+sepa|vir\s+inst)\b/i;

/**
 * Détecte un virement sortant (VIR INST / VIR SEPA négatif) adressé à une personne physique
 * (hors virements internes vers le titulaire, réglage « Mes noms », ou comptes d'épargne).
 */
export function isOutgoingPeerTransfer({
  label,
  rawLabel,
  counterpartyName,
  amount,
  ownerNames,
}: {
  label?: string;
  rawLabel?: string;
  counterpartyName?: string;
  amount: number;
  ownerNames?: readonly string[];
}): boolean {
  if (typeof amount !== "number" || amount >= 0) return false;
  if (matchesOwnerName(`${label || ""} ${rawLabel || ""} ${counterpartyName || ""}`, ownerNames, amount)) {
    return false;
  }

  const combined = normalizeText(`${label || ""} ${rawLabel || ""} ${counterpartyName || ""}`)
    .replace(/[*_/|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!combined) return false;

  if (PEER_TRANSFER_INTERNAL_KEYWORDS_RX.test(combined)) return false;
  if (PEER_TRANSFER_ENTITY_BLOCKLIST_RX.test(combined)) return false;

  const rawNorm = normalizeText(rawLabel || label || "").replace(/\s+/g, " ").trim();
  const labelNorm = normalizeText(label || "").replace(/\s+/g, " ").trim();
  const hasTransferPrefix =
    PEER_TRANSFER_PREFIX_RX.test(rawNorm) ||
    PEER_TRANSFER_PREFIX_RX.test(labelNorm) ||
    /\b(vir\s+inst|vir\s+sepa|virement\s+(?:sepa|instantane|emis))\b/i.test(combined);
  if (!hasTransferPrefix) return false;

  const cleanedCandidate = normalizeText(
    counterpartyName || cleanMerchantName(rawLabel || label || "")
  )
    .replace(/^(?:m|mme|mr|mlle)\.?\s+/i, "")
    // « VIR INST CLAIRE MARTIN Virement de <émetteur> » : seul le bénéficiaire compte.
    .replace(/\s+(?:virement|vir)\s+(?:de|depuis)\s+.*$/i, "")
    .replace(/[^a-z\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleanedCandidate) return false;
  if (PEER_TRANSFER_INTERNAL_KEYWORDS_RX.test(cleanedCandidate)) return false;
  if (PEER_TRANSFER_ENTITY_BLOCKLIST_RX.test(cleanedCandidate)) return false;

  const words = cleanedCandidate
    .split(" ")
    .filter((w) => w.length >= 2 && /^[a-z]+(?:-[a-z]+)*$/.test(w));

  return words.length >= 2 && words.length <= 5;
}
