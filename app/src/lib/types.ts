import { OWNER_RULE_PREFIX, matchesOwnerName } from "./ownerNames";
import {
  CategoryKey,
  OFFICIAL_CATEGORIES,
  OfficialCategory,
  getCategoryLabel,
  resolveCategoryKey,
} from "./categories";
import type { KronaSettings } from "./settings";

export { OFFICIAL_CATEGORIES, type OfficialCategory, type CategoryKey, getCategoryLabel, resolveCategoryKey };

export type Transaction = {
  id: string;
  name: string;
  type: string;
  categoryKey?: CategoryKey;
  amount: number;
  date: string;
  month: string;
  isSubscription?: boolean;
  isRecurring?: boolean;
  isInternalTransfer?: boolean;
  excludeFromSpending?: boolean;
  excludeFromIncome?: boolean;
  accountId?: string;
  account?: "BoursoBank" | "Crédit Agricole" | "Caisse d'Épargne" | "LCL" | string;
  rawName?: string;
  /** Libellé brut d'origine fourni par la banque (intitulé complet, remittance, nom du tiers, code MCC). */
  rawLabel?: string;
  updatedAt?: string;
  source?: "csv" | "bank" | "manual";
  /** UID Enable Banking du sous-compte d'origine (multi-comptes : courant, épargne…). */
  bankAccountUid?: string;
  /** Empreinte permanente du compte (identification_hash Enable Banking, stable d'une session à l'autre). */
  bankAccountHash?: string;
  /** Identifiant unique fourni par Enable Banking (entry_reference ou transaction_id). */
  bankTransactionId?: string;
  /** Référence d'écriture bancaire Enable Banking (entry_reference). */
  entryReference?: string;
  /** Code catégorie commerçant ISO 18245 (MCC) fourni par Open Banking. */
  mcc?: string;
  /** Nom brut du créancier ou débiteur renvoyé par l'API bancaire. */
  counterpartyName?: string;
  /** Solde comptable après opération s'il est renvoyé par l'API bancaire. */
  balanceAfterTransaction?: number;
  /** Identifiant du lot d'import ou de synchronisation. */
  importBatchId?: string;
};

export interface RawTransaction {
  id: string;
  date: string;
  label: string;
  amount: number;
  rawLabel?: string;
  account?: string;
  accountId?: string;
  month?: string;
  source?: "csv" | "bank" | "manual";
  bankAccountUid?: string;
  bankAccountHash?: string;
  bankTransactionId?: string;
  entryReference?: string;
  mcc?: string;
  counterpartyName?: string;
  balanceAfterTransaction?: number;
  importBatchId?: string;
}

export type FixedIncomeSettings = {
  salary: number;
  aids: number;
  autoApply: boolean;
  savingsGoal?: number;
  rent?: number;
  loans?: number;
  utilities?: number;
};

export type BankRefreshQuota = {
  limit: number;
  used: number;
  remaining: number;
  timestamps: string[];
  resetAt?: string | null;
};

export type LearningRuleSource = "user_manual" | "system_regex" | "ai_suggested";

export interface LearningRuleItem {
  categorie: string;
  merchantName?: string;
  isSubscription?: boolean;
  isInternalTransfer?: boolean;
  excludeFromSpending?: boolean;
  excludeFromIncome?: boolean;
  updatedAt?: string;
  source?: LearningRuleSource;
  confidence?: number;
  matchCount?: number;
  direction?: "debit" | "credit";
}

export type LearningRuleMap = Record<string, LearningRuleItem>;

export type OperationOverrideItem = {
  name?: string;
  categoryKey?: CategoryKey;
  updatedAt: string;
};

export type OperationOverrideMap = Record<string, OperationOverrideItem>;

export type BankSessionInfo = {
  sessionId: string;
  aspspName: string;
  aspspCountry: string;
  accountName?: string;
  accounts: Array<{
    uid: string;
    identificationHash?: string;
    iban?: string;
    name?: string;
    product?: string;
    details?: string;
    currency?: string;
    balance?: number;
    balanceType?: string;
    balanceUpdatedAt?: string;
    /** Type DSP2 (CACC courant, SVGS épargne, CARD…). */
    cashAccountType?: string;
  }>;
  connectedAt: string;
  /** Fin de validité du consentement DSP2 (ISO). Au-delà, une reconnexion est requise. */
  validUntil?: string;
  /** Résultat de la dernière tentative : avertissements partiels (ex. un sous-compte indisponible). */
  lastSyncWarnings?: string[];
  lastSyncedAt?: string;
  refreshTimestamps?: string[];
  refreshQuota?: BankRefreshQuota;
};

export type AccountInfo = {
  id: string;
  name: string;
  bank: "BoursoBank" | "Crédit Agricole" | "Caisse d'Épargne" | "LCL" | "Autre" | string;
  type: "Compte courant" | "Livret d'épargne" | "Carte bancaire";
  accountNumber?: string;
  initialBalance?: number;
  color?: string;
  updatedAt?: string;
  isHidden?: boolean;
  source?: "csv" | "bank" | "manual";
  bankAccountUid?: string;
  bankAccountHash?: string;
  balanceType?: string;
  balanceUpdatedAt?: string;
  isLiveBalance?: boolean;
};

export type { KronaSettings };

export const INTERNAL_TRANSFER_CATEGORY = "Autre";
export const REGULARISATION_CATEGORY = "Autre";

function normalizeForMatch(value?: string | null): string {
  return (value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

/** Texte normalis\u00e9 r\u00e9duit \u00e0 des mots s\u00e9par\u00e9s par un espace, encadr\u00e9 d'espaces (matching sur mots entiers). */
function toWordSpace(value?: string | null): string {
  const words = normalizeForMatch(value).replace(/[^a-z0-9+]+/g, " ").trim();
  return words ? ` ${words} ` : " ";
}

const CARD_PAYMENT_PREFIX_RX = /^(cb|carte|card|paiement (par )?carte|paiement cb)\b/;

/** Paiement par carte bancaire (libell\u00e9 \u00ab CB \u2026 \u00bb, \u00ab CARTE \u2026 \u00bb ou mention \u00ab card \u00bb). */
export const isCardPaymentLabel = (tx: { name?: string; rawName?: string; rawLabel?: string }): boolean => {
  const labels = [tx.rawLabel, tx.rawName, tx.name].map((l) => toWordSpace(l).trim());
  return labels.some((l) => CARD_PAYMENT_PREFIX_RX.test(l) || / card /.test(` ${l} `));
};

const TRANSFER_MARKER_RX = /\b(vir|virement|virements|transfert)\b/;
const REGUL_KEYWORD_RX = /\b(regularisation|regularisations|regul|reguls|ajustement|ajustements)\b/;
/** Contexte qui fait d'une régularisation un mouvement neutre : virement, ou régularisation du compte / du solde. */
const REGUL_NEUTRAL_CONTEXT_RX = /\b(vir|virement|virements|transfert|compte|comptes|solde)\b/;

/** Régularisation neutre par libellé (« VIR REGULARISATION », « REGULARISATION DE COMPTE », « AJUSTEMENT DE SOLDE »). */
export const isNeutralRegularisationLabel = (normalizedLabel: string): boolean =>
  REGUL_KEYWORD_RX.test(normalizedLabel) && REGUL_NEUTRAL_CONTEXT_RX.test(normalizedLabel);

/**
 * Cr\u00e9dit d'int\u00e9r\u00eats d'\u00e9pargne (\u00ab INTERETS LIVRET A \u00bb, \u00ab REMUNERATION LIVRET BOURSO+ \u00bb) :
 * c'est un revenu, jamais un virement interne, m\u00eame si le libell\u00e9 contient \u00ab livret \u00bb.
 */
export const isSavingsInterestCredit = (tx: {
  name?: string;
  rawName?: string;
  rawLabel?: string;
  amount?: number;
}): boolean => {
  if (typeof tx.amount !== "number" || tx.amount <= 0) return false;
  const combined = normalizeForMatch(`${tx.name || ""} ${tx.rawName || ""} ${tx.rawLabel || ""}`);
  if (/\b(agios|debiteur|debiteurs)\b/.test(combined)) return false;
  if (TRANSFER_MARKER_RX.test(combined)) return false;
  return (
    /\binter[e]ts?\b/.test(combined) ||
    /\bremuneration\s+(de\s+|du\s+)?(livret|epargne|compte\s+epargne|ldds|lep|cel|pel)\b/.test(combined)
  );
};

export const isRegularisationCategory = (category?: string): boolean => {
  if (!category) return false;
  const c = normalizeForMatch(category);
  return (
    c === "regularisation" ||
    c === "regularisations" ||
    c === "regul" ||
    c === "reguls" ||
    c === "ajustement" ||
    c === "ajustements" ||
    c === "ajustement comptable" ||
    c === "ajustements comptables" ||
    c === "regularisation & ajustement" ||
    c === "regularisation de compte" ||
    c === "regularisation de solde" ||
    c === "ajustement de solde" ||
    c === "ajustement de compte" ||
    c.includes("regularisation") ||
    c.includes("ajustement")
  );
};

export const isRegularisationTransaction = (
  tx: {
    name?: string;
    type?: string;
    rawName?: string;
    excludeFromIncome?: boolean;
    excludeFromSpending?: boolean;
    isInternalTransfer?: boolean;
  }
): boolean => {
  if (isRegularisationCategory(tx.type)) return true;
  // Une régularisation n'est neutre que si c'est un virement ou une régularisation du compte :
  // « AJUSTEMENT LOYER » ou « REGULARISATION FRAIS BANCAIRES » restent de vraies opérations.
  return isNeutralRegularisationLabel(normalizeForMatch(`${tx.name || ""} ${tx.rawName || ""}`));
};

export const isInternalTransferCategory = (category?: string): boolean => {
  if (!category) return false;
  if (isRegularisationCategory(category)) return true;
  const c = normalizeForMatch(category);
  return (
    c === "virement interne" ||
    c === "virements internes" ||
    c === "epargne & tresorerie" ||
    c === "epargne interne" ||
    c === "virement compte a compte" ||
    c === "comptes a comptes" ||
    c === "mouvements internes" ||
    c === "transfert interne" ||
    c === "transferts internes" ||
    c.includes("virement interne") ||
    c.includes("compte a compte") ||
    c.includes("mouvements internes") ||
    c.includes("transfert interne")
  );
};

/**
 * Vérifie si une opération correspond à une règle d'exclusion utilisateur (Paramètres > Banque)
 * ou à un mouvement interne / régularisation.
 */
export const matchesExclusionRules = (
  tx: {
    name?: string;
    rawName?: string;
    rawLabel?: string;
    counterpartyName?: string;
    type?: string;
    amount?: number;
  },
  exclusionRules?: readonly string[]
): boolean => {
  if (!Array.isArray(exclusionRules) || exclusionRules.length === 0) return false;
  const haystack = toWordSpace(
    `${tx.name || ""} ${tx.rawName || ""} ${tx.rawLabel || ""} ${tx.counterpartyName || ""} ${tx.type || ""}`
  );
  if (!haystack.trim()) return false;

  // Un paiement par carte n'est jamais un virement interne : « Trade Republic » ne doit pas
  // exclure un achat réglé avec la carte Trade Republic.
  if (isCardPaymentLabel(tx)) return false;

  // Règles « Mes noms » : un virement à son propre nom, en tenant compte du sens
  // (sur un débit, « Virement de <titulaire> » n'est que l'émetteur).
  const ownerNames = exclusionRules
    .filter((rule) => rule.startsWith(OWNER_RULE_PREFIX))
    .map((rule) => rule.slice(OWNER_RULE_PREFIX.length));
  if (
    ownerNames.length > 0 &&
    matchesOwnerName(
      `${tx.name || ""} ${tx.rawName || ""} ${tx.rawLabel || ""} ${tx.counterpartyName || ""}`,
      ownerNames,
      tx.amount
    )
  ) {
    return true;
  }

  // Correspondance sur mots entiers : « PEA » n'exclut ni « Pearl Street Bar » ni « Pearson ».
  return exclusionRules.some((rule) => {
    if (rule.startsWith(OWNER_RULE_PREFIX)) return false;
    const normRule = toWordSpace(rule).trim();
    return normRule.length > 0 && haystack.includes(` ${normRule} `);
  });
};

export const isInternalTransferTransaction = (
  tx: {
    name?: string;
    type?: string;
    rawName?: string;
    rawLabel?: string;
    counterpartyName?: string;
    isInternalTransfer?: boolean;
    excludeFromSpending?: boolean;
    excludeFromIncome?: boolean;
    amount?: number;
  },
  exclusionRules?: readonly string[]
): boolean => {
  if (Boolean(tx.isInternalTransfer || tx.excludeFromSpending || tx.excludeFromIncome)) return true;
  // Les intérêts d'un livret sont un revenu : ni le mot « livret » ni la règle « Livret A » ne les excluent.
  if (isSavingsInterestCredit(tx)) return false;
  if (isInternalTransferCategory(tx.type)) return true;
  if (isRegularisationCategory(tx.type)) return true;
  if (isRegularisationTransaction(tx)) return true;
  if (matchesExclusionRules(tx, exclusionRules)) return true;

  // Détection par mots-clés internes sur libellés bancaires ou noms de comptes propres
  const combined = normalizeForMatch(
    `${tx.name || ""} ${tx.rawName || ""} ${tx.rawLabel || ""} ${tx.counterpartyName || ""}`
  );

  return Boolean(
    combined.includes("livret") ||
    /\bldds\b/.test(combined) ||
    /\bpea\b/.test(combined) ||
    combined.includes("bourso+") ||
    combined.includes("virement depuis boursobank") ||
    combined.includes("virement vers boursobank") ||
    combined.includes("vir depuis boursobank") ||
    combined.includes("vir vers boursobank") ||
    combined.includes("virement interne") ||
    combined.includes("comptes a comptes") ||
    combined.includes("compte a compte") ||
    combined.includes("mouvements internes") ||
    combined.includes("transfert interne") ||
    /\b(virement|vir)\s+(vers|depuis)\s+(livret|ldds|pea|epargne|bourso|mon compte|compte)\b/i.test(
      combined
    ) ||
    /\b(vir interne|vir compte)\b/.test(combined)
  );
};

export const isSubscriptionCategory = (category?: string): boolean => {
  if (!category) return false;
  const c = normalizeForMatch(category);
  return (
    c === "abonnements" ||
    c === "abonnements & forfaits" ||
    c === "subscriptions" ||
    c === "forfaits" ||
    c.startsWith("abonnement") ||
    c.startsWith("subscription")
  );
};

export const isSalaryTransaction = (
  tx: { name: string; amount: number; type?: string; rawName?: string; isInternalTransfer?: boolean; excludeFromSpending?: boolean; excludeFromIncome?: boolean },
  referenceSalary = 0,
  exclusionRules?: readonly string[]
): boolean => {
  if (tx.amount <= 0 || isInternalTransferTransaction(tx, exclusionRules) || isRegularisationTransaction(tx) || tx.excludeFromIncome) return false;
  const key = resolveCategoryKey(tx.type);
  if (key === "sante" || key === "remboursements") return false;
  // Ventes d'occasion, impôts remboursés, primes ponctuelles : revenus, jamais un salaire.
  if (key === "revenus_annexes" || key === "revenus_exceptionnels") return false;
  // « REMUNERATION LIVRET » contient « remuneration » mais n'est pas un salaire.
  if (isSavingsInterestCredit(tx)) return false;
  const combined = normalizeForMatch(`${tx.name || ""} ${tx.rawName || ""}`);

  if (combined.match(/\b(regularisation|regul|reguls|ajustement|ajustements)\b/i)) return false;
  if (combined.match(/\b(caf|crous|france travail|pole emploi|aide|allocation|apl|bourse)\b/i)) return false;
  if (combined.match(/remboursement|avoir|lydia|wero|paylib|leboncoin|vinted|cpam|ameli|mutuelle|assurance/i)) return false;

  const matchesKeyword = Boolean(
    combined.match(/salaire|paie|paye|remuneration|appointement|appointements|galeries|employeur|traitement\s+net/i)
  );

  const isSignificantIncome =
    key === "revenus" &&
    (tx.amount >= 500 || (referenceSalary > 0 && tx.amount >= referenceSalary * 0.5));

  return matchesKeyword || isSignificantIncome;
};

export const isAidTransaction = (
  tx: { name: string; amount: number; type?: string; rawName?: string; isInternalTransfer?: boolean; excludeFromSpending?: boolean; excludeFromIncome?: boolean },
  exclusionRules?: readonly string[]
): boolean => {
  if (tx.amount <= 0 || isInternalTransferTransaction(tx, exclusionRules) || isRegularisationTransaction(tx) || tx.excludeFromIncome) return false;
  const key = resolveCategoryKey(tx.type);
  if (key === "sante" || key === "remboursements") return false;
  const combined = normalizeForMatch(`${tx.name || ""} ${tx.rawName || ""}`);

  if (combined.match(/\b(regularisation|regul|reguls|ajustement|ajustements)\b/i)) return false;
  if (combined.match(/\b(cpam|ameli|mutuelle|remboursement)\b/i)) return false;

  return Boolean(
    combined.match(/\b(caf|crous|france travail|pole emploi|aide|allocation|apl|bourse)\b/i)
  );
};

// Liste initiale vide : aucune transaction de démonstration codée en dur
export const initialDemoTransactions: Transaction[] = [];

// --- MODULE INVESTISSEMENTS ---
export type InvestmentEnvelope = "PEA" | "CTO" | "Assurance Vie" | "Or & Matières" | "Crypto" | "Autre";

export type InvestmentAssetClass = "ETF" | "Action" | "Or & Matières" | "Crypto" | "Autre";

export type InvestmentOrderType = "buy" | "sell" | "dividend";

export interface InvestmentOrder {
  id: string;
  symbol: string;
  name: string;
  isin?: string;
  envelope: InvestmentEnvelope;
  assetClass: InvestmentAssetClass;
  type: InvestmentOrderType;
  date: string; // YYYY-MM-DD
  quantity: number;
  unitPriceEur: number;
  feesEur: number;
  inputMode?: "amount" | "quantity";
  /** Achat : versement programmé (DCA) ou achat ponctuel (apport initial, renforcement). */
  kind?: InvestmentOrderKind;
  note?: string;
  updatedAt?: string;
}

export type InvestmentOrderKind = "dca" | "ponctuel";

/**
 * Un achat compte dans le suivi DCA s'il est marqué « dca ». Sans marque (ordres créés avant
 * le champ `kind`) : DCA s'il ne dépasse pas 2 fois l'objectif mensuel, ponctuel sinon.
 */
export function isDcaContribution(
  order: Pick<InvestmentOrder, "type" | "kind" | "quantity" | "unitPriceEur" | "feesEur">,
  monthlyGoal: number
): boolean {
  if (order.type !== "buy") return false;
  if (order.kind) return order.kind === "dca";
  if (!(monthlyGoal > 0)) return true;
  const amount = order.quantity * order.unitPriceEur + (order.feesEur || 0);
  return amount <= monthlyGoal * 2;
}

export interface PeaMetadata {
  openedAt: string | null; // YYYY-MM-DD
  depositCap: number; // Défaut légal : 150 000 €
}

export interface InvestmentsData {
  orders: InvestmentOrder[];
  pea: PeaMetadata;
  deletedOrderIds?: string[];
}

export const DEFAULT_PEA_DEPOSIT_CAP = 150000;

export const createEmptyInvestmentsData = (): InvestmentsData => ({
  orders: [],
  pea: {
    openedAt: null,
    depositCap: DEFAULT_PEA_DEPOSIT_CAP,
  },
  deletedOrderIds: [],
});
