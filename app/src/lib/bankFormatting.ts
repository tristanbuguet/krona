import { AccountInfo } from "./types";

/**
 * Nettoie et formate le libellé commercial lisible de la banque connectée.
 * Remplace tout intitulé technique ("Boursorama Banque", "Mock ASPSP", etc.) par un nom bancaire propre (ex. "BoursoBank").
 */
export function formatBankDisplayName(
  aspspName?: string | null,
  accountName?: string | null
): string {
  const combined = `${aspspName || ""} ${accountName || ""}`.trim().toLowerCase();
  const isSandbox = combined.includes("sandbox") || combined.includes("mock");

  if (combined.includes("bourso")) {
    return isSandbox ? "BoursoBank (Sandbox)" : "BoursoBank";
  }
  if (combined.includes("agricole")) {
    return isSandbox ? "Crédit Agricole (Sandbox)" : "Crédit Agricole";
  }
  if (combined.includes("epargne") || combined.includes("caisse")) {
    return isSandbox ? "Caisse d'Épargne (Sandbox)" : "Caisse d'Épargne";
  }
  if (combined.includes("lcl")) {
    return isSandbox ? "LCL (Sandbox)" : "LCL";
  }
  if (!aspspName || aspspName.toLowerCase().includes("mock") || aspspName.trim() === "Mock ASPSP") {
    return isSandbox ? "BoursoBank (Sandbox)" : "BoursoBank";
  }

  // Nettoyage de préfixes techniques résiduels
  const cleaned = aspspName
    .replace(/\b(mock|aspsp|sandbox|test)\b/gi, "")
    .replace(/[-_]+/g, " ")
    .trim();

  if (!cleaned) return "BoursoBank";
  return isSandbox ? `${cleaned} (Sandbox)` : cleaned;
}

/**
 * Détermine si une transaction provient d'une synchronisation bancaire Open Banking (Enable Banking)
 * ou est rattachée au compte bancaire synchronisé (ex. BoursoBank).
 */
export function isLinkedBankTransaction(
  tx: { id?: string; account?: string; source?: string },
  customBankNames?: Set<string> | string[]
): boolean {
  // 1. Si explicitement marquée comme provenant de la banque synchronisée
  if (tx.source === "bank") {
    return true;
  }
  // 2. Si identifiant technique Open Banking (Enable Banking)
  if (typeof tx.id === "string" && tx.id.startsWith("eb_")) {
    return true;
  }
  // 3. Les transactions CSV manuelles ne doivent JAMAIS être supprimées
  if (tx.source === "csv") {
    return false;
  }
  if (typeof tx.id === "string" && /^(bourso|ca|ce|lcl|csv)_/i.test(tx.id)) {
    return false;
  }
  // 4. Comptes techniques de bac à sable Open Banking ou rattachés à la banque liée
  const acc = (tx.account || "").trim().toLowerCase();
  if (!acc) return false;
  if (
    acc === "boursobank" ||
    acc === "boursobank (sandbox)" ||
    acc.includes("bourso") ||
    acc === "mock aspsp" ||
    acc === "banque sandbox"
  ) {
    return true;
  }
  if (customBankNames) {
    for (const name of customBankNames) {
      if (name && acc === name.toLowerCase()) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Détermine si une transaction provient d'un ancien import CSV.
 */
export function isCsvTransaction(tx: { id?: string; source?: string }): boolean {
  if (tx.source === "csv") return true;
  if (!tx.source && typeof tx.id === "string" && /^(bourso|ca|ce|lcl|csv)_/i.test(tx.id)) {
    return true;
  }
  return false;
}

/**
 * Détermine si un compte enregistré provient de la liaison bancaire synchronisée.
 */
export function isLinkedBankAccount(
  account: {
    id?: string;
    name?: string;
    source?: string;
    bankAccountUid?: string;
    bankAccountHash?: string;
  },
  customBankNames?: Set<string> | string[]
): boolean {
  if (account.source === "bank") return true;
  if (account.bankAccountUid && account.bankAccountUid.trim().length > 0) return true;
  if (account.bankAccountHash && account.bankAccountHash.trim().length > 0) return true;
  if (account.id && account.id.startsWith("eb_")) return true;
  const name = (account.name || "").trim().toLowerCase();
  if (!name) return false;
  if (
    name === "boursobank" ||
    name === "boursobank (sandbox)" ||
    name.includes("bourso") ||
    name.includes("mock aspsp") ||
    name.includes("banque sandbox")
  ) {
    return true;
  }
  if (customBankNames) {
    for (const bName of customBankNames) {
      if (bName && name === bName.toLowerCase()) {
        return true;
      }
    }
  }
  return false;
}

export function isSavingsAccountInfo(account?: {
  type?: string;
  name?: string;
  product?: string;
  details?: string;
  cashAccountType?: string;
} | null): boolean {
  if (!account) return false;
  const cashType = account.cashAccountType?.toUpperCase() || "";
  if (cashType === "SVGS" || cashType === "MOMA" || cashType === "ONDP") return true;
  const combined = `${account.type || ""} ${account.name || ""} ${account.product || ""} ${account.details || ""}`.toLowerCase();
  return /livret|bourso\s*\+|[eé]pargne|ldds|\blep\b|\bpel\b|\bcel\b|\bcsl\b|saving/i.test(combined);
}

export function isGenericBankAccountName(name?: string): boolean {
  const rawName = (name || "").trim();
  if (!rawName) return true;
  return /^(compte(\s+(bancaire|boursobank|boursorama(\s+banque)?|lcl|mock\s+aspsp|caisse\s+d['’]?[eé]pargne|cr[eé]dit\s+agricole))?|account|cacc|svgs|card|otrh|other|savings?|checking|current|boursobank|boursorama(\s+banque)?)$/i.test(
    rawName
  );
}

/**
 * Détermine un nom d'affichage clair pour un compte Enable Banking
 * (ex: "Livret Bourso+", "Livret A", "LDDS", "Compte courant") à partir de name, product, details et cashAccountType.
 */
export function resolveBankAccountDisplayName(account?: {
  name?: string;
  product?: string;
  details?: string;
  cashAccountType?: string;
} | null): string {
  if (!account) return "Compte bancaire";
  const rawName = (account.name || "").trim();
  const product = (account.product || "").trim();
  const details = (account.details || "").trim();
  const cashType = (account.cashAccountType || "").toUpperCase();
  const combined = `${rawName} ${product} ${details}`.toLowerCase();

  if (/bourso\s*\+/i.test(combined)) return "Livret Bourso+";
  if (/livret\s*a\b/.test(combined)) return "Livret A";
  if (/\bldds\b|d[eé]veloppement durable/.test(combined)) return "LDDS";
  if (/livret\s*jeune/.test(combined)) return "Livret Jeune";
  if (/livret\s*d['’]?[eé]pargne\s*populaire|\blep\b/.test(combined)) return "LEP";
  if (/\bpel\b|plan\s*[eé]pargne\s*logement/.test(combined)) return "PEL";
  if (/\bcel\b|compte\s*[eé]pargne\s*logement/.test(combined)) return "CEL";
  if (/\bcsl\b|compte\s*sur\s*livret/.test(combined)) return "Compte sur Livret";

  if (!isGenericBankAccountName(rawName)) {
    return rawName;
  }

  if (cashType === "SVGS" || cashType === "MOMA" || cashType === "ONDP" || /livret|[eé]pargne|saving/i.test(combined)) {
    return product && !/svgs|moma|ondp|saving/i.test(product) ? product : "Livret d'épargne";
  }
  if (cashType === "CARD") {
    return product || "Carte bancaire";
  }
  return product && !/cacc|checking|current/i.test(product) ? product : "Compte courant";
}


