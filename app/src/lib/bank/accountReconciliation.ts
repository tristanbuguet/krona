/** Rapprochement des comptes bancaires (soldes, libellés, banque). */
import { AccountInfo, BankSessionInfo } from "../types";
import { formatBankDisplayName, EnableBankingResolvedBalance, mapCashAccountType } from "../enableBanking";
import { resolveBankAccountDisplayName, isGenericBankAccountName } from "../bankFormatting";

export function resolveAccountBankBrand(aspspLabel: string): AccountInfo["bank"] {
  const lower = (aspspLabel || "").toLowerCase();
  if (lower.includes("agricole")) return "Crédit Agricole";
  if (lower.includes("epargne") || lower.includes("épargne") || lower.includes("caisse")) {
    return "Caisse d'Épargne";
  }
  if (lower.includes("lcl")) return "LCL";
  return formatBankDisplayName(aspspLabel) || "BoursoBank";
}

export interface ReconcileBankAccountsParams {
  sessionAccounts: BankSessionInfo["accounts"];
  balanceDetails: Map<string, EnableBankingResolvedBalance>;
  existingAccounts?: AccountInfo[];
  previousSessionAccountUids?: string[];
  previousSessionAccountHashes?: string[];
  aspspLabel: string;
  nowIso: string;
  replaceStaleSessionAccounts?: boolean;
}

/**
 * Réconcilie les comptes Enable Banking avec la liste AccountInfo persistée :
 * - Apparie en priorité par `identificationHash` permanent (résiste au changement de `uid` entre sessions),
 *   puis par numéro masqué + type, puis par `uid`.
 * - Met à jour les soldes temps réel, types DSP2 (Livret A, Livret Bourso+, LDDS, Compte courant) et métadonnées.
 * - Préserve les comptes manuels (ex. Livret Bourso+ suivi manuellement) et renommages personnalisés.
 */
export function reconcileBankAccounts({
  sessionAccounts,
  balanceDetails,
  existingAccounts = [],
  previousSessionAccountUids = [],
  previousSessionAccountHashes = [],
  aspspLabel,
  nowIso,
  replaceStaleSessionAccounts = false,
}: ReconcileBankAccountsParams): AccountInfo[] {
  const bankBrand = resolveAccountBankBrand(aspspLabel);
  const defaultIbanFallback = `•••• ${(bankBrand || "BANQUE").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10) || "BANQUE"}`;

  const sessionByHash = new Map<string, BankSessionInfo["accounts"][number]>();
  const sessionByUid = new Map<string, BankSessionInfo["accounts"][number]>();
  const sessionByMaskedType = new Map<string, BankSessionInfo["accounts"][number]>();

  for (const meta of sessionAccounts) {
    if (!meta?.uid) continue;
    sessionByUid.set(meta.uid, meta);
    if (meta.identificationHash) {
      sessionByHash.set(meta.identificationHash, meta);
    }
    if (meta.iban) {
      const displayName = resolveBankAccountDisplayName(meta);
      const t = mapCashAccountType(meta.cashAccountType, displayName);
      sessionByMaskedType.set(`•••• ${meta.iban.slice(-4)}_${t}`, meta);
    }
  }

  const prevSessionUidSet = new Set(previousSessionAccountUids.filter(Boolean));
  const prevSessionHashSet = new Set(previousSessionAccountHashes.filter(Boolean));
  const seenUids = new Set<string>();
  const reconciled: AccountInfo[] = [];

  for (const existing of existingAccounts) {
    const uid = existing.bankAccountUid || (existing.id.startsWith("eb_acc_") ? existing.id.replace(/^eb_acc_/, "") : "");
    const hash = existing.bankAccountHash || "";
    const isManualAccount =
      existing.source !== "bank" && !uid && !hash && !existing.id.startsWith("eb_acc_");

    if (isManualAccount) {
      reconciled.push(existing);
      continue;
    }

    const maskedKey = existing.accountNumber ? `${existing.accountNumber}_${existing.type}` : "";
    const meta =
      (hash ? sessionByHash.get(hash) : undefined) ||
      (uid ? sessionByUid.get(uid) : undefined) ||
      (maskedKey ? sessionByMaskedType.get(maskedKey) : undefined);

    if (!meta) {
      // Sur une nouvelle autorisation complète de la même banque, retirer les anciens comptes remplacés de la session précédente
      if (replaceStaleSessionAccounts && ((uid && prevSessionUidSet.has(uid)) || (hash && prevSessionHashSet.has(hash)))) {
        continue;
      }
      const liveBal = uid ? balanceDetails.get(uid) : undefined;
      reconciled.push(
        liveBal
          ? {
              ...existing,
              initialBalance: liveBal.amount,
              isLiveBalance: true,
              balanceType: liveBal.balanceType,
              balanceUpdatedAt: nowIso,
              updatedAt: nowIso,
            }
          : existing
      );
      continue;
    }

    if (seenUids.has(meta.uid)) {
      continue;
    }
    seenUids.add(meta.uid);

    const resolvedName = resolveBankAccountDisplayName(meta);
    const resolvedType = mapCashAccountType(meta.cashAccountType, resolvedName);
    const liveBal = balanceDetails.get(meta.uid);
    const hasLiveNumber = Boolean(liveBal) || typeof meta.balance === "number";
    const nextBalance = liveBal
      ? liveBal.amount
      : typeof meta.balance === "number"
        ? meta.balance
        : existing.initialBalance;

    reconciled.push({
      ...existing,
      id: existing.id || `eb_acc_${meta.identificationHash ? meta.identificationHash.slice(-16) : meta.uid}`,
      name: isGenericBankAccountName(existing.name) ? resolvedName : existing.name,
      bank: existing.bank || bankBrand,
      type: resolvedType,
      accountNumber: meta.iban ? `•••• ${meta.iban.slice(-4)}` : existing.accountNumber || defaultIbanFallback,
      initialBalance: nextBalance,
      updatedAt: nowIso,
      source: "bank",
      bankAccountUid: meta.uid,
      ...(meta.identificationHash ? { bankAccountHash: meta.identificationHash } : {}),
      balanceType: liveBal?.balanceType || existing.balanceType,
      balanceUpdatedAt: liveBal ? nowIso : existing.balanceUpdatedAt,
      isLiveBalance: hasLiveNumber ? true : existing.isLiveBalance,
    });
  }

  for (const meta of sessionAccounts) {
    if (!meta?.uid || seenUids.has(meta.uid)) continue;
    seenUids.add(meta.uid);

    const resolvedName = resolveBankAccountDisplayName(meta);
    const resolvedType = mapCashAccountType(meta.cashAccountType, resolvedName);
    const liveBal = balanceDetails.get(meta.uid);
    const hasLiveNumber = Boolean(liveBal) || typeof meta.balance === "number";

    reconciled.push({
      id: `eb_acc_${meta.identificationHash ? meta.identificationHash.slice(-16) : meta.uid}`,
      name: resolvedName,
      bank: bankBrand,
      type: resolvedType,
      accountNumber: meta.iban ? `•••• ${meta.iban.slice(-4)}` : defaultIbanFallback,
      initialBalance: liveBal ? liveBal.amount : typeof meta.balance === "number" ? meta.balance : 0,
      updatedAt: nowIso,
      source: "bank",
      bankAccountUid: meta.uid,
      ...(meta.identificationHash ? { bankAccountHash: meta.identificationHash } : {}),
      balanceType: liveBal?.balanceType,
      balanceUpdatedAt: liveBal ? nowIso : undefined,
      isLiveBalance: hasLiveNumber,
    });
  }

  return reconciled;
}
