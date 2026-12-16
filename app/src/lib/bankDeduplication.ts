import { cleanMerchantName, normalizeText } from "./categorization";
import { RawTransaction, Transaction } from "./types";
import { isCsvTransaction } from "./bankFormatting";
import { cleanOpenBankingMerchantLabel } from "./bank/merchantLabels";
import { buildDeduplicationSignature } from "./bank/dedupKeys";
import { cleanDatabaseDuplicates } from "./bank/duplicateCleanup";
export * from "./bank/refreshQuota";
export * from "./bank/merchantLabels";
export * from "./bank/dedupKeys";
export * from "./bank/creditDrift";
export * from "./bank/duplicateCleanup";

/**
 * Purge toutes les anciennes opérations issues d'un import CSV.
 */
export function purgeCsvTransactions(transactions: Transaction[]): {
  transactions: Transaction[];
  purgedCsvCount: number;
} {
  if (!Array.isArray(transactions) || transactions.length === 0) {
    return { transactions: [], purgedCsvCount: 0 };
  }
  const kept = transactions.filter((tx) => tx && !isCsvTransaction(tx));
  return {
    transactions: kept,
    purgedCsvCount: transactions.length - kept.length,
  };
}

/**
 * Déduplication multi-comptes bancaires (ex: BoursoBank Compte Courant CACC + Carte Débit CARD).
 * Si une opération carte débitée immédiatement sur le compte courant apparaît à la fois
 * sur le compte courant et sur le compte carte, l'entrée carte est un miroir technique :
 * seule l'opération du compte courant est conservée.
 */
export function deduplicateCrossAccountBankTransactions(
  rawList: RawTransaction[],
  accountsMeta?: Array<{ uid: string; cashAccountType?: string; name?: string }>
): RawTransaction[] {
  if (!Array.isArray(rawList) || rawList.length <= 1) {
    return Array.isArray(rawList) ? rawList : [];
  }

  const cardUids = new Set<string>();
  const checkingUids = new Set<string>();

  if (Array.isArray(accountsMeta)) {
    for (const acc of accountsMeta) {
      const type = (acc.cashAccountType || "").toUpperCase();
      const name = (acc.name || "").toLowerCase();
      if (type === "CARD" || name.includes("carte") || name.includes("card")) {
        cardUids.add(acc.uid);
      } else if (
        type === "CACC" ||
        name.includes("courant") ||
        name.includes("dépôt") ||
        name.includes("depot") ||
        name.includes("checking")
      ) {
        checkingUids.add(acc.uid);
      }
    }
  }

  // Passe 0 : déduplication stricte si deux sous-comptes renvoient exactement le même ID bancaire + montant signé
  const seenEbRef = new Map<string, RawTransaction>();
  const refFilteredList: RawTransaction[] = [];
  for (const tx of rawList) {
    const ebRef = (tx.entryReference || tx.bankTransactionId || "").trim();
    if (ebRef) {
      const refKey = `${ebRef}_${Math.round(tx.amount * 100)}`;
      const existing = seenEbRef.get(refKey);
      if (existing) {
        const existingIsCard = existing.bankAccountUid ? cardUids.has(existing.bankAccountUid) : false;
        const currIsCard = tx.bankAccountUid ? cardUids.has(tx.bankAccountUid) : false;
        const existingIsChecking = existing.bankAccountUid ? checkingUids.has(existing.bankAccountUid) : false;
        const currIsChecking = tx.bankAccountUid ? checkingUids.has(tx.bankAccountUid) : false;
        const replace =
          (existingIsCard && !currIsCard) ||
          (!existingIsChecking && currIsChecking) ||
          ((tx.rawLabel || "").length > (existing.rawLabel || "").length && currIsCard === existingIsCard);
        if (replace) {
          seenEbRef.set(refKey, tx);
          const idx = refFilteredList.indexOf(existing);
          if (idx !== -1) refFilteredList[idx] = tx;
        }
        continue;
      }
      seenEbRef.set(refKey, tx);
    }
    refFilteredList.push(tx);
  }

  // Passe 1 : élimination des reflets CARD décalés de ±2 jours par rapport à une écriture identique sur compte courant
  const distinctAccounts = new Set(refFilteredList.map((t) => t.bankAccountUid).filter(Boolean));
  let filteredForCardDrift = refFilteredList;
  if (distinctAccounts.size > 1 && cardUids.size > 0) {
    const DAY_MS = 24 * 60 * 60 * 1000;
    const primaryEntries = refFilteredList.filter((t) => !t.bankAccountUid || !cardUids.has(t.bankAccountUid));
    filteredForCardDrift = refFilteredList.filter((tx) => {
      if (!tx.bankAccountUid || !cardUids.has(tx.bankAccountUid)) return true;
      const cardSlug = normalizeText(cleanOpenBankingMerchantLabel(tx.label, true) || cleanMerchantName(tx.label)).replace(/[^a-z0-9]/g, "");
      const cardCents = Math.round(tx.amount * 100);
      const cardTime = Date.parse(tx.date);
      if (isNaN(cardTime)) return true;
      const hasCheckingMirror = primaryEntries.some((p) => {
        if (p.bankAccountUid === tx.bankAccountUid) return false;
        if (Math.round(p.amount * 100) !== cardCents) return false;
        const pTime = Date.parse(p.date);
        if (isNaN(pTime) || Math.abs(pTime - cardTime) > 2 * DAY_MS) return false;
        const pSlug = normalizeText(cleanOpenBankingMerchantLabel(p.label, true) || cleanMerchantName(p.label)).replace(/[^a-z0-9]/g, "");
        return Boolean(cardSlug && pSlug && (cardSlug === pSlug || cardSlug.includes(pSlug) || pSlug.includes(cardSlug)));
      });
      return !hasCheckingMirror;
    });
  }

  const sigGroups = new Map<string, Array<{ tx: RawTransaction; isCard: boolean }>>();

  for (const tx of filteredForCardDrift) {
    const cleaned = cleanOpenBankingMerchantLabel(tx.label, true) || cleanMerchantName(tx.label);
    const slug = normalizeText(cleaned).replace(/[^a-z0-9]/g, "");
    const sig = `${tx.date}_${tx.amount.toFixed(2)}_${slug}`;
    const isCard = tx.bankAccountUid ? cardUids.has(tx.bankAccountUid) : false;

    const list = sigGroups.get(sig) || [];
    list.push({ tx, isCard });
    sigGroups.set(sig, list);
  }

  const result: RawTransaction[] = [];
  const occurrenceTracker = new Map<string, number>();

  for (const entries of sigGroups.values()) {
    if (entries.length === 1) {
      const tx = entries[0].tx;
      const accSlug = (tx.bankAccountHash || "").replace(/[^a-zA-Z0-9]/g, "").slice(-8).toLowerCase();
      const baseKey = `${tx.date}_${tx.amount}_${normalizeText(tx.label).replace(/[^a-z0-9]/g, "-").slice(0, 30)}`;
      const occ = (occurrenceTracker.get(baseKey) || 0) + 1;
      occurrenceTracker.set(baseKey, occ);
      result.push({ ...tx, id: accSlug ? `eb_${accSlug}_${baseKey}_${occ}` : `eb_${baseKey}_${occ}` });
      continue;
    }

    // Regrouper par compte bancaire source
    const byAccount = new Map<string, Array<{ tx: RawTransaction; isCard: boolean }>>();
    for (const entry of entries) {
      const accUid = entry.tx.bankAccountUid || "default";
      const list = byAccount.get(accUid) || [];
      list.push(entry);
      byAccount.set(accUid, list);
    }

    // Nombre d'exemplaires réels constatés au maximum sur un seul sous-compte
    const maxCopiesInSingleAccount = Math.max(
      ...Array.from(byAccount.values()).map((l) => l.length)
    );

    let keptEntries: Array<{ tx: RawTransaction; isCard: boolean }> = [];

    const hasChecking = entries.some((e) => !e.isCard);
    const hasCard = entries.some((e) => e.isCard);

    if (hasChecking && hasCard) {
      // Priorité absolue au compte courant / non-carte
      const nonCardEntries = entries.filter((e) => !e.isCard);
      const nonCardByAccount = new Map<string, Array<{ tx: RawTransaction; isCard: boolean }>>();
      for (const e of nonCardEntries) {
        const accUid = e.tx.bankAccountUid || "default";
        const list = nonCardByAccount.get(accUid) || [];
        list.push(e);
        nonCardByAccount.set(accUid, list);
      }
      const bestAcc = Array.from(nonCardByAccount.entries()).sort(
        (a, b) => b[1].length - a[1].length
      )[0];
      keptEntries = (bestAcc ? bestAcc[1] : nonCardEntries).slice(0, maxCopiesInSingleAccount);
    } else {
      // Multi-comptes sans distinction de carte (ou types non renseignés par la banque) :
      // On sélectionne le sous-compte principal le plus complet sans jamais multiplier par le nombre de comptes
      const sortedAccounts = Array.from(byAccount.entries()).sort((a, b) => {
        if (b[1].length !== a[1].length) return b[1].length - a[1].length;
        const aIsChecking = a[1].some((e) => checkingUids.has(e.tx.bankAccountUid || ""));
        const bIsChecking = b[1].some((e) => checkingUids.has(e.tx.bankAccountUid || ""));
        if (aIsChecking && !bIsChecking) return -1;
        if (!aIsChecking && bIsChecking) return 1;
        const aHasRef = a[1].some((e) => Boolean(e.tx.entryReference));
        const bHasRef = b[1].some((e) => Boolean(e.tx.entryReference));
        if (aHasRef && !bHasRef) return -1;
        if (!aHasRef && bHasRef) return 1;
        return 0;
      });
      keptEntries = (sortedAccounts[0] ? sortedAccounts[0][1] : entries).slice(0, maxCopiesInSingleAccount);
    }

    for (const e of keptEntries) {
      const tx = e.tx;
      const accSlug = (tx.bankAccountHash || "").replace(/[^a-zA-Z0-9]/g, "").slice(-8).toLowerCase();
      const baseKey = `${tx.date}_${tx.amount}_${normalizeText(tx.label).replace(/[^a-z0-9]/g, "-").slice(0, 30)}`;
      const occ = (occurrenceTracker.get(baseKey) || 0) + 1;
      occurrenceTracker.set(baseKey, occ);
      result.push({ ...tx, id: accSlug ? `eb_${accSlug}_${baseKey}_${occ}` : `eb_${baseKey}_${occ}` });
    }
  }

  return result.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}


/**
 * Choisit la version la plus riche et la plus récente parmi plusieurs transactions en doublon.
 */
export function pickBestTransaction(candidates: Transaction[]): Transaction {
  if (candidates.length === 1) return candidates[0];

  return candidates.reduce((best, curr) => {
    const bestScore =
      (best.type && best.type !== "Autre" ? 20 : 0) +
      (best.isSubscription ? 5 : 0) +
      (best.isInternalTransfer ? 5 : 0) +
      (best.source === "bank" ? 2 : 0) +
      (best.updatedAt ? Date.parse(best.updatedAt) / 1e12 : 0);

    const currScore =
      (curr.type && curr.type !== "Autre" ? 20 : 0) +
      (curr.isSubscription ? 5 : 0) +
      (curr.isInternalTransfer ? 5 : 0) +
      (curr.source === "bank" ? 2 : 0) +
      (curr.updatedAt ? Date.parse(curr.updatedAt) / 1e12 : 0);

    return currScore > bestScore ? curr : best;
  });
}




/**
 * Déduplication avant toute insertion (Appariement un pour un) :
 * - Vérifie si une opération avec la même date, le même montant exact et le même commerçant nettoyé existe déjà.
 * - Si l'opération existe déjà, garde l'existante ("Si une opération existe déjà, garde l'existante").
 * - Si l'opération existante est en attente (PDNG) et que la validée (BOOK) arrive, met à jour vers BOOK.
 * - Deux achats identiques le même jour restent deux opérations si la source en contient deux.
 * - Filtre et rejette toute transaction entrante en attente (PDNG / PEND).
 */
export function deduplicateBeforeInsertion(
  incomingTransactions: Transaction[],
  existingTransactions: Transaction[]
): {
  newTransactions: Transaction[];
  allMergedTransactions: Transaction[];
  removedDuplicatesCount: number;
} {
  if (!Array.isArray(incomingTransactions) || incomingTransactions.length === 0) {
    return {
      newTransactions: [],
      allMergedTransactions: Array.isArray(existingTransactions) ? existingTransactions : [],
      removedDuplicatesCount: 0,
    };
  }

  // 1. Filtrer les opérations entrantes : ne garder strictement que les validées (BOOK / BOOKED)
  const validIncoming = incomingTransactions.filter((tx) => {
    const rawStatus = ((tx as unknown as { status?: string }).status || "").toUpperCase();
    if (rawStatus === "PDNG" || rawStatus === "PEND" || rawStatus === "PENDING") {
      return false;
    }
    return true;
  });

  // 2. Construire le pool des opérations existantes groupées par signature comptable
  const existingPool = new Map<string, Transaction[]>();
  const existingIds = new Set<string>();
  const updatedExistingList = (existingTransactions || []).map((t) => ({ ...t }));

  for (const ex of updatedExistingList) {
    if (ex && ex.id) existingIds.add(ex.id);
    const sig = buildDeduplicationSignature(ex.date, ex.amount, ex.name);
    const list = existingPool.get(sig) || [];
    list.push(ex);
    existingPool.set(sig, list);
  }

  const newTransactions: Transaction[] = [];
  let removedDuplicatesCount = 0;

  // 3. Appariement un pour un sur chaque opération entrante
  for (const inc of validIncoming) {
    if (!inc || !inc.id) continue;

    // Déjà présente par ID strict
    const existingById = updatedExistingList.find((e) => e.id === inc.id);
    if (existingById) {
      const existingStatus = ((existingById as unknown as { status?: string }).status || "").toUpperCase();
      if (
        existingStatus === "PDNG" ||
        existingStatus === "PEND" ||
        (existingById as unknown as { isPending?: boolean }).isPending
      ) {
        existingById.updatedAt = inc.updatedAt || new Date().toISOString();
        (existingById as unknown as { status: string }).status = "BOOK";
        (existingById as unknown as { isPending: boolean }).isPending = false;
        if (existingById.type === "Autre" && inc.type && inc.type !== "Autre") {
          existingById.type = inc.type;
        }
      }
      removedDuplicatesCount++;
      continue;
    }

    // Priorité 1 : Déjà présente par identifiant Enable Banking unique (entry_reference ou transaction_id)
    const incEbId = inc.bankTransactionId || inc.entryReference;
    if (incEbId) {
      const existingByEbId = updatedExistingList.find((e) => {
        const eEbId = e.bankTransactionId || e.entryReference;
        return Boolean(eEbId && eEbId === incEbId);
      });
      if (existingByEbId) {
        if (inc.updatedAt) existingByEbId.updatedAt = inc.updatedAt;
        if (existingByEbId.type === "Autre" && inc.type && inc.type !== "Autre") {
          existingByEbId.type = inc.type;
        }
        removedDuplicatesCount++;
        continue;
      }
    }

    // Priorité 2 : Signature date + montant + commerçant nettoyé (pour comparer avec CSV / historique)
    const sig = buildDeduplicationSignature(inc.date, inc.amount, inc.name);
    const available = existingPool.get(sig);

    if (available && available.length > 0) {
      // Une opération existe déjà pour cette dépense : on garde l'existante
      const matched = available.shift()!;
      const matchedStatus = ((matched as unknown as { status?: string }).status || "").toUpperCase();

      // Si l'existante était en attente (PDNG), la validée (BOOK) la remplace/met à niveau
      if (matchedStatus === "PDNG" || matchedStatus === "PEND" || (matched as unknown as { isPending?: boolean }).isPending) {
        matched.updatedAt = inc.updatedAt || new Date().toISOString();
        (matched as unknown as { status: string }).status = "BOOK";
        (matched as unknown as { isPending: boolean }).isPending = false;
        if (matched.type === "Autre" && inc.type && inc.type !== "Autre") {
          matched.type = inc.type;
        }
      }

      removedDuplicatesCount++;
      continue;
    }

    // Aucun appariement existant : c'est un achat légitime nouveau (ou un deuxième achat identique)
    newTransactions.push(inc);
    existingIds.add(inc.id);
  }

  const allMergedTransactions = [...newTransactions, ...updatedExistingList].sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
  );

  return {
    newTransactions,
    allMergedTransactions,
    removedDuplicatesCount,
  };
}



/**
 * Assainit et déduplique définitivement une liste de transactions financières.
 * Utilise l'algorithme d'audit et de déduplication cleanDatabaseDuplicates pour garantir
 * qu'aucun doublon ne subsiste tout en préservant fidèlement les achats réels multiples.
 */
export function sanitizeAndDeduplicateTransactions(transactions: Transaction[]): Transaction[] {
  return cleanDatabaseDuplicates(transactions).cleanedTransactions;
}

/**
 * Durée restante avant expiration du consentement DSP2 (en jours, arrondi inférieur). null si inconnue.
 */
export function daysUntilConsentExpiry(
  validUntil?: string | null,
  nowMs: number = Date.now()
): number | null {
  if (!validUntil) return null;
  const ms = Date.parse(validUntil);
  if (isNaN(ms)) return null;
  return Math.floor((ms - nowMs) / (24 * 3600 * 1000));
}
