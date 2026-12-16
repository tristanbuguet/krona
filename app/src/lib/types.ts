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
  const combined = normalizeForMatch(`${tx.name || ""} ${tx.rawName || ""}`);
  return Boolean(
    combined.match(/\b(regularisation|regul|reguls|ajustement|ajustements)\b/i) ||
    combined.includes("regularisation") ||
    combined.includes("ajustement") ||
    combined.includes("regul ") ||
    combined.startsWith("regul") ||
    combined.includes(" vir regul")
  );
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
  },
  exclusionRules?: readonly string[]
): boolean => {
  if (!Array.isArray(exclusionRules) || exclusionRules.length === 0) return false;
  const haystack = normalizeForMatch(
    `${tx.name || ""} ${tx.rawName || ""} ${tx.rawLabel || ""} ${tx.counterpartyName || ""} ${tx.type || ""}`
  );
  if (!haystack) return false;

  return exclusionRules.some((rule) => {
    const normRule = normalizeForMatch(rule);
    return normRule.length > 0 && haystack.includes(normRule);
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
  },
  exclusionRules?: readonly string[]
): boolean => {
  if (Boolean(tx.isInternalTransfer || tx.excludeFromSpending || tx.excludeFromIncome)) return true;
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
    combined.includes("tristan buguet") ||
    combined.includes("buguet tristan") ||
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
    combined.match(/\b(vir interne|vir compte|vir regul|regul|regularisation|ajustement)\b/i)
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
  if (key === "sante" || tx.type === "Virements proches & Remboursements") return false;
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
  if (key === "sante" || tx.type === "Virements proches & Remboursements") return false;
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
  note?: string;
  updatedAt?: string;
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
