/** Diagnostic et nettoyage des doublons déjà en base. */
import { Transaction } from "../types";
import { buildDeduplicationSignature, isStrictRecurringSubscription, getTransactionSortAge, mergeRichTransactionMetadata, resolveTransactionSource, getImportBatchId, getTransactionLotKey, mapCashAccountType } from "./dedupKeys";
import { areLikelyDriftedCreditDuplicates } from "./creditDrift";

export interface DuplicateDiagnosticCopy {
  id: string;
  source: "csv" | "bank" | "manual";
  sourceLabel: string;
  lotId: string;
  insertedAt?: string;
  bankAccountId?: string;
  account?: string;
  bankTransactionId?: string;
}

export interface DuplicateSignatureDiagnostic {
  signature: string;
  merchant: string;
  date: string;
  amount: number;
  totalCopies: number;
  lotsCount: number;
  keptCopiesCount: number;
  removedCopiesCount: number;
  copies: DuplicateDiagnosticCopy[];
}

export interface BankDiagnosticReport {
  linkedAccountsCount: number;
  linkedAccountNames: string[];
  totalSignatures: number;
  duplicateSignaturesCount: number;
  totalDuplicatesCount: number;
  signatures: DuplicateSignatureDiagnostic[];
}

/**
 * Diagnostic en lecture seule des doublons bancaires et des comptes liés.
 * N'écrit strictement rien en base ni en mémoire.
 */
export function diagnoseBankDuplicates(
  transactions: Transaction[],
  accountsMeta?: Array<{ uid?: string; name?: string; cashAccountType?: string }>
): BankDiagnosticReport {
  const linkedAccountNames: string[] = [];
  const seenAccountNames = new Set<string>();

  if (Array.isArray(accountsMeta) && accountsMeta.length > 0) {
    for (const a of accountsMeta) {
      const name = a.name || mapCashAccountType(a.cashAccountType, a.name);
      if (name && !seenAccountNames.has(name)) {
        seenAccountNames.add(name);
        linkedAccountNames.push(name);
      }
    }
  } else {
    for (const t of transactions) {
      if (t.source === "bank" || (typeof t.id === "string" && t.id.startsWith("eb_")) || t.bankAccountUid) {
        const name = t.account || "Compte bancaire lié";
        if (name && !seenAccountNames.has(name)) {
          seenAccountNames.add(name);
          linkedAccountNames.push(name);
        }
      }
    }
  }

  const sigMap = new Map<string, Array<{ tx: Transaction; index: number }>>();
  for (let i = 0; i < transactions.length; i++) {
    const tx = transactions[i];
    if (!tx) continue;
    const sig = buildDeduplicationSignature(tx.date, tx.amount, tx.name);
    const list = sigMap.get(sig) || [];
    list.push({ tx, index: i });
    sigMap.set(sig, list);
  }

  const signatures: DuplicateSignatureDiagnostic[] = [];
  let totalDuplicatesCount = 0;

  for (const [sig, items] of sigMap.entries()) {
    const first = items[0].tx;
    const copies: DuplicateDiagnosticCopy[] = items.map((item) => {
      const src = resolveTransactionSource(item.tx);
      return {
        id: item.tx.id,
        source: src,
        sourceLabel: src === "csv" ? "CSV" : "Banque",
        lotId: getImportBatchId(item.tx, item.index),
        insertedAt: item.tx.updatedAt,
        bankAccountId: item.tx.bankAccountUid,
        account: item.tx.account,
        bankTransactionId: item.tx.bankTransactionId || item.tx.entryReference,
      };
    });

    const lotCounts = new Map<string, number>();
    for (const item of items) {
      const lotKey = getTransactionLotKey(item.tx, item.index);
      lotCounts.set(lotKey, (lotCounts.get(lotKey) || 0) + 1);
    }
    const maxCopiesInSingleLot = Math.max(...Array.from(lotCounts.values()));
    const keptCopiesCount = Math.min(items.length, maxCopiesInSingleLot);
    const removedCopiesCount = Math.max(0, items.length - keptCopiesCount);
    totalDuplicatesCount += removedCopiesCount;

    signatures.push({
      signature: sig,
      merchant: first.name,
      date: first.date,
      amount: first.amount,
      totalCopies: items.length,
      lotsCount: lotCounts.size,
      keptCopiesCount,
      removedCopiesCount,
      copies,
    });
  }

  const duplicateSignaturesCount = signatures.filter((s) => s.removedCopiesCount > 0).length;

  return {
    linkedAccountsCount: linkedAccountNames.length,
    linkedAccountNames,
    totalSignatures: signatures.length,
    duplicateSignaturesCount,
    totalDuplicatesCount,
    signatures,
  };
}

/**
 * Nettoyage des données existantes (par lot d'import) :
 * - Pour chaque signature, regroupe les opérations par lot d'import (source + date d'insertion de la même synchro).
 * - Conserve le nombre d'exemplaires du lot qui en contient le plus.
 * - Supprime tous les exemplaires en plus, venant des autres lots.
 *   Exemple : 1 signature présente 1 fois dans 3 lots différents donne 1 exemplaire gardé.
 *   Une signature présente 2 fois dans un seul lot donne 2 exemplaires gardés (deux vrais achats).
 * - En cas d'égalité, garde les opérations CSV puis les plus anciennes.
 * - Dédoublonne en priorité sur l'identifiant Enable Banking (entry_reference ou transaction_id),
 *   puis sur la signature date + montant + commerçant nettoyé.
 * Ne fait aucun appel réseau vers Enable Banking.
 */
export function cleanDatabaseDuplicates(
  transactions: Transaction[],
  options?: {
    dryRun?: boolean;
    apply?: boolean;
    accountsMeta?: Array<{ uid?: string; name?: string; cashAccountType?: string }>;
  }
): {
  cleanedTransactions: Transaction[];
  removedDuplicatesCount: number;
  removedTransactions: Transaction[];
  diagnosticReport: BankDiagnosticReport;
} {
  const diagnosticReport = diagnoseBankDuplicates(transactions, options?.accountsMeta);

  if (!Array.isArray(transactions) || transactions.length <= 1) {
    return {
      cleanedTransactions: Array.isArray(transactions) ? transactions : [],
      removedDuplicatesCount: 0,
      removedTransactions: [],
      diagnosticReport,
    };
  }

  // 1. Déduplication prioritaire par identifiant Enable Banking unique (entry_reference / bankTransactionId)
  // Clé sur le compte permanent (bankAccountHash) + montant en centimes, indépendante du uid de session
  const byEbId = new Map<string, { tx: Transaction; index: number }>();
  const ebDuplicates: Transaction[] = [];
  const afterEbDedup: Array<{ tx: Transaction; index: number }> = [];

  for (let i = 0; i < transactions.length; i++) {
    const tx = transactions[i];
    if (!tx || !tx.id) continue;
    const ebId = (tx.entryReference || tx.bankTransactionId || "").trim();
    if (ebId && (tx.source === "bank" || tx.id.startsWith("eb_"))) {
      const compositeEbKey = `${tx.bankAccountHash || "default"}_${ebId}_${Math.round(tx.amount * 100)}`;
      const existing = byEbId.get(compositeEbKey);
      if (!existing) {
        byEbId.set(compositeEbKey, { tx, index: i });
        afterEbDedup.push({ tx, index: i });
      } else {
        const existingAge = getTransactionSortAge(existing.tx, existing.index);
        const currentAge = getTransactionSortAge(tx, i);
        if (currentAge < existingAge) {
          const enriched = mergeRichTransactionMetadata(tx, existing.tx);
          ebDuplicates.push(existing.tx);
          const foundIdx = afterEbDedup.findIndex((item) => item.tx === existing.tx);
          if (foundIdx !== -1) afterEbDedup[foundIdx] = { tx: enriched, index: i };
          byEbId.set(compositeEbKey, { tx: enriched, index: i });
        } else {
          const enriched = mergeRichTransactionMetadata(existing.tx, tx);
          ebDuplicates.push(tx);
          const foundIdx = afterEbDedup.findIndex((item) => item.tx === existing.tx);
          if (foundIdx !== -1) afterEbDedup[foundIdx] = { tx: enriched, index: existing.index };
          byEbId.set(compositeEbKey, { tx: enriched, index: existing.index });
        }
      }
    } else {
      afterEbDedup.push({ tx, index: i });
    }
  }

  // 2. Déduplication par identifiant strict d'opération (id)
  const byId = new Map<string, { tx: Transaction; index: number }>();
  const idDuplicates: Transaction[] = [...ebDuplicates];

  for (const item of afterEbDedup) {
    const existing = byId.get(item.tx.id);
    if (!existing) {
      byId.set(item.tx.id, item);
    } else {
      const existingAge = getTransactionSortAge(existing.tx, existing.index);
      const currentAge = getTransactionSortAge(item.tx, item.index);
      if (currentAge < existingAge) {
        const enriched = mergeRichTransactionMetadata(item.tx, existing.tx);
        idDuplicates.push(existing.tx);
        byId.set(item.tx.id, { tx: enriched, index: item.index });
      } else {
        const enriched = mergeRichTransactionMetadata(existing.tx, item.tx);
        idDuplicates.push(item.tx);
        byId.set(item.tx.id, { tx: enriched, index: existing.index });
      }
    }
  }

  const uniqueByIdList = Array.from(byId.values()).sort((a, b) => a.index - b.index);

  // 3. Regroupement par signature comptable (date + montant exact + commerçant nettoyé)
  const sigGroups = new Map<string, Array<{ tx: Transaction; index: number }>>();
  for (const item of uniqueByIdList) {
    const sig = buildDeduplicationSignature(item.tx.date, item.tx.amount, item.tx.name);
    const list = sigGroups.get(sig) || [];
    list.push(item);
    sigGroups.set(sig, list);
  }

  const keptResult: Transaction[] = [];
  const removedDuplicates: Transaction[] = [...idDuplicates];

  for (const group of sigGroups.values()) {
    if (group.length === 1) {
      keptResult.push(group[0].tx);
      continue;
    }

    // Gestion du cas BOOK vs PDNG
    const hasBook = group.some((item) => {
      const s = ((item.tx as unknown as { status?: string }).status || "").toUpperCase();
      return s === "BOOK" || s === "BOOKED";
    });
    const nonPdngGroup = hasBook
      ? group.filter((item) => {
          const s = ((item.tx as unknown as { status?: string }).status || "").toUpperCase();
          const isPending = (item.tx as unknown as { isPending?: boolean }).isPending;
          if (s === "PDNG" || s === "PEND" || isPending) {
            removedDuplicates.push(item.tx);
            return false;
          }
          return true;
        })
      : group;

    if (nonPdngGroup.length <= 1) {
      if (nonPdngGroup.length === 1) keptResult.push(nonPdngGroup[0].tx);
      continue;
    }

    // Cas abonnement strict (Uber One, Bouygues Telecom, Basic Fit, Netflix, Loyer...) :
    if (isStrictRecurringSubscription(nonPdngGroup[0].tx.name)) {
      const sorted = [...nonPdngGroup].sort(
        (a, b) => getTransactionSortAge(a.tx, a.index) - getTransactionSortAge(b.tx, b.index)
      );
      const bestCategory = sorted.find((i) => i.tx.type && i.tx.type !== "Autre")?.tx.type;
      const oldestTx = { ...sorted[0].tx };
      if (bestCategory && oldestTx.type === "Autre") {
        oldestTx.type = bestCategory;
      }
      if (!oldestTx.rawLabel) {
        const rLabel = sorted.find((i) => i.tx.rawLabel)?.tx.rawLabel;
        if (rLabel) oldestTx.rawLabel = rLabel;
      }
      keptResult.push(oldestTx);
      for (let j = 1; j < sorted.length; j++) {
        removedDuplicates.push(sorted[j].tx);
      }
      continue;
    }

    // Règle du lot d'import (source + date d'insertion de la même synchro) :
    // - Regroupe les opérations par lot d'import
    // - Conserve le nombre d'exemplaires du lot qui en contient le plus
    // - Supprime tous les exemplaires en plus, venant des autres lots
    // - En cas d'égalité, garde les opérations CSV puis les plus anciennes
    const lotsMap = new Map<
      string,
      {
        lotKey: string;
        source: "csv" | "bank" | "manual";
        lotId: string;
        insertedAt?: string;
        items: Array<{ tx: Transaction; index: number }>;
      }
    >();

    for (const item of nonPdngGroup) {
      const lotKey = getTransactionLotKey(item.tx, item.index);
      const src = resolveTransactionSource(item.tx);
      const existing = lotsMap.get(lotKey);
      if (!existing) {
        lotsMap.set(lotKey, {
          lotKey,
          source: src,
          lotId: getImportBatchId(item.tx, item.index),
          insertedAt: item.tx.updatedAt,
          items: [item],
        });
      } else {
        existing.items.push(item);
      }
    }

    const lots = Array.from(lotsMap.values());
    const getMaxCopiesInLot = (lot: { items: Array<{ tx: Transaction; index: number }> }): number => {
      // Si les opérations dans ce lot possèdent des bankAccountUid distincts, elles proviennent du miroir multi-comptes
      const byAcc = new Map<string, number>();
      for (const item of lot.items) {
        const accKey = item.tx.bankAccountUid || "default";
        byAcc.set(accKey, (byAcc.get(accKey) || 0) + 1);
      }
      return Math.max(...Array.from(byAcc.values()));
    };
    const maxCopiesInSingleLot = Math.max(...lots.map(getMaxCopiesInLot));

    // Déterminer le rang d'occurrence de chaque transaction (1, 2...)
    const getOccurrenceRank = (item: { tx: Transaction; index: number }, rankInLot: number): number => {
      const match = item.tx.id.match(/_(\d+)$/);
      if (match) {
        const val = parseInt(match[1], 10);
        if (!isNaN(val) && val > 0 && val <= maxCopiesInSingleLot) return val;
      }
      return rankInLot + 1;
    };

    // Grouper les candidats par rang d'occurrence
    const byOccurrenceRank = new Map<number, Array<{ tx: Transaction; index: number }>>();

    for (const lot of lots) {
      lot.items.forEach((item, idx) => {
        const rank = getOccurrenceRank(item, idx);
        const list = byOccurrenceRank.get(rank) || [];
        list.push(item);
        byOccurrenceRank.set(rank, list);
      });
    }

    // Pour chaque rang d'occurrence (1 jusqu'à maxCopiesInSingleLot) :
    // Sélectionner le meilleur exemplaire : CSV prioritaire sur Banque, puis plus ancien (getTransactionSortAge).
    const sortedRanks = Array.from(byOccurrenceRank.keys())
      .sort((a, b) => a - b)
      .slice(0, maxCopiesInSingleLot);

    const keptForSig: Transaction[] = [];
    const removedForSig: Transaction[] = [];
    const coveredItems = new Set<{ tx: Transaction; index: number }>();

    for (const rank of sortedRanks) {
      const candidates = byOccurrenceRank.get(rank)!;
      const sorted = [...candidates].sort((a, b) => {
        const aHasRef = Boolean(a.tx.entryReference || a.tx.bankTransactionId);
        const bHasRef = Boolean(b.tx.entryReference || b.tx.bankTransactionId);
        if (aHasRef && !bHasRef) return -1;
        if (!aHasRef && bHasRef) return 1;
        const aHasCat = Boolean(a.tx.type && a.tx.type !== "Autre");
        const bHasCat = Boolean(b.tx.type && b.tx.type !== "Autre");
        if (aHasCat && !bHasCat) return -1;
        if (!aHasCat && bHasCat) return 1;
        return getTransactionSortAge(a.tx, a.index) - getTransactionSortAge(b.tx, b.index);
      });

      let best = { ...sorted[0].tx };
      coveredItems.add(sorted[0]);

      // Enrichissement de catégorie et métadonnées si "Autre" ou champs manquants
      for (let k = 1; k < sorted.length; k++) {
        best = mergeRichTransactionMetadata(best, sorted[k].tx);
        coveredItems.add(sorted[k]);
        removedForSig.push(sorted[k].tx);
      }

      keptForSig.push(best);
    }

    // Tout élément excédentaire au-delà de maxCopiesInSingleLot est supprimé
    for (const item of nonPdngGroup) {
      if (!coveredItems.has(item)) {
        removedForSig.push(item.tx);
      }
    }

    keptResult.push(...keptForSig);
    removedDuplicates.push(...removedForSig);
  }

  // 4. Garde-fou anti-doublon sur les crédits / salaires (>= 10 €) à ±2 jours avec dérive de date ou de libellé
  const finalKept: Transaction[] = [];
  for (let i = 0; i < keptResult.length; i++) {
    const curr = keptResult[i];
    if (!curr) continue;
    if (curr.amount >= 10) {
      const matchIdx = finalKept.findIndex((kept) => areLikelyDriftedCreditDuplicates(kept, curr));
      if (matchIdx !== -1) {
        const existing = finalKept[matchIdx];
        const existingScore = getTransactionSortAge(existing, matchIdx);
        const currScore = getTransactionSortAge(curr, i);
        if (currScore < existingScore) {
          finalKept[matchIdx] = mergeRichTransactionMetadata(curr, existing);
          removedDuplicates.push(existing);
        } else {
          finalKept[matchIdx] = mergeRichTransactionMetadata(existing, curr);
          removedDuplicates.push(curr);
        }
        continue;
      }
    }
    finalKept.push(curr);
  }

  const cleanedTransactions = finalKept.sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
  );

  return {
    cleanedTransactions,
    removedDuplicatesCount: removedDuplicates.length,
    removedTransactions: removedDuplicates,
    diagnosticReport,
  };
}
