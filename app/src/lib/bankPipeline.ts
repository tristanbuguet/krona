import { categorizeLocally, findLearnedRule, isOutgoingPeerTransfer, normalizeText, cleanMerchantName } from "./categorization";
import { CATEGORIES, isIncomeCategory, resolveCategoryKey } from "./categories";
import { RawTransaction, Transaction, isSubscriptionCategory, isInternalTransferCategory, isRegularisationCategory } from "./types";
import { LearningRuleMap } from "./cloudSync";
import { generateSandboxMockTransactions, cleanOpenBankingMerchantLabel, formatBankDisplayName } from "./enableBanking";
import { sanitizeAndDeduplicateTransactions, isStrictRecurringSubscription, pickBestTransaction, purgeCsvTransactions, cleanDatabaseDuplicates, areLikelyDriftedCreditDuplicates, mergeRichTransactionMetadata } from "./bankDeduplication";
import { normalizeAiCategory, AI_BATCH_SIZE, AiOrphanItem, runGeminiOrphanEnrichment, enrichOrphansWithGemini } from "./bank/aiCategorization";
export * from "./bank/aiCategorization";
export * from "./bank/accountReconciliation";
export { sanitizeAndDeduplicateTransactions, isStrictRecurringSubscription, pickBestTransaction };

/**
 * Signature comptable d'une opération : date d'opération + montant signé exact (le signe porte le sens du flux)
 * + commerçant nettoyé (scories de terminal supprimées). Indépendante des identifiants techniques éphémères
 * et du statut PEND/BOOK, elle sert de clé unique de déduplication bancaire et CSV.
 */
export function buildDeduplicationSignature(date: string, amount: number, name: string): string {
  const cleaned = cleanOpenBankingMerchantLabel(name || "", true) || cleanMerchantName(name);
  const cleanSlug = normalizeText(cleaned).replace(/[^a-z0-9]/g, "");
  const roundedAmount = Math.round(amount * 100) / 100;
  return `${date}_${roundedAmount.toFixed(2)}_${cleanSlug}`;
}

export interface BankPipelineOptions {
  rawTransactions: RawTransaction[];
  existingTransactions?: Transaction[];
  learningRules?: LearningRuleMap;
  aspspLabel?: string;
  enableSandboxFallback?: boolean;
  skipAiEnrichment?: boolean;
  /** Purge automatiquement les anciennes opérations CSV (défaut : true). */
  purgeCsv?: boolean;
  /** Début de la fenêtre couverte par l'extraction bancaire (YYYY-MM-DD). Défaut : plus ancienne date entrante. */
  historyStartDate?: string;
  aiCategorizer?: (items: Array<AiOrphanItem>) => Promise<Map<string, string>>;
  /** Réglage « Mes noms » : virements au nom du titulaire = virements internes. */
  ownerNames?: readonly string[];
}

export interface BankPipelineResult {
  candidateTransactions: Transaction[];
  deduplicatedNewTransactions: Transaction[];
  allMergedTransactions: Transaction[];
  learningRules: LearningRuleMap;
  usedSandboxFallback: boolean;
  /** Nombre de doublons historiques supprimés lors de cette exécution. */
  removedDuplicatesCount: number;
  /** Nombre d'anciennes opérations CSV purgées. */
  purgedCsvCount: number;
  /** Nombre réel d'opérations nouvelles (hors mises à niveau d'existantes). */
  addedCount: number;
}

function applyCategoryToTransaction(tx: Transaction, newCat: string, nowIso: string): Transaction {
  const isRegul = isRegularisationCategory(newCat);
  const isInternal =
    isInternalTransferCategory(newCat) ||
    isRegul ||
    Boolean(tx.isInternalTransfer && resolveCategoryKey(newCat) === "autre");
  const resolvedKey = isInternal ? "autre" : resolveCategoryKey(newCat);
  const resolvedLabel = CATEGORIES[resolvedKey].label;
  const isSub = tx.amount < 0 && !isInternal && isSubscriptionCategory(resolvedLabel);

  return {
    ...tx,
    type: resolvedLabel,
    categoryKey: resolvedKey,
    isSubscription: isSub,
    isRecurring: isSub,
    isInternalTransfer: isInternal,
    excludeFromSpending: isInternal,
    excludeFromIncome: isInternal || isRegul,
    updatedAt: nowIso,
  };
}

/**
 * Exécute le pipeline complet d'ingestion bancaire en 3 étapes obligatoires :
 * - Étape A (Local) : expressions régulières locales + MCC ISO 18245
 * - Étape B (Règles utilisateur) : dictionnaire `learningRules` mémorisé (scopé par sens +/-)
 * - Étape C (Appel IA obligatoire) : enrichissement Gemini pour toutes les opérations "Autre"
 */
export async function executeBankIngestionPipeline({
  rawTransactions,
  existingTransactions = [],
  learningRules = {},
  aspspLabel = "BoursoBank",
  enableSandboxFallback = true,
  skipAiEnrichment = false,
  purgeCsv = true,
  historyStartDate,
  aiCategorizer,
  ownerNames,
}: BankPipelineOptions): Promise<BankPipelineResult> {
  const cleanAspspLabel = formatBankDisplayName(aspspLabel);
  let effectiveRaw = [...rawTransactions];
  let usedSandboxFallback = false;

  const { transactions: purgedExisting, purgedCsvCount } =
    purgeCsv !== false
      ? purgeCsvTransactions(existingTransactions)
      : { transactions: [...existingTransactions], purgedCsvCount: 0 };

  const preClean = cleanDatabaseDuplicates(purgedExisting, { apply: true });
  const baseExisting = preClean.cleanedTransactions;

  // Cas de secours Sandbox vide : injecter un jeu réaliste complet si aucune opération réelle
  if (effectiveRaw.length === 0 && enableSandboxFallback && baseExisting.length === 0) {
    effectiveRaw = generateSandboxMockTransactions(cleanAspspLabel);
    usedSandboxFallback = true;
  }

  const nowIso = new Date().toISOString();
  const rulesCopy: LearningRuleMap = { ...learningRules };

  // Étape A & B sur les opérations entrantes (Regex locales + MCC + LearningRules)
  const candidateMapById = new Map<string, Transaction>();
  const candidateTransactions: Transaction[] = effectiveRaw.map((raw) => {
    const cleanedName = cleanOpenBankingMerchantLabel(raw.label, true) || raw.label;
    const matchedRule = findLearnedRule(
      cleanedName,
      raw.rawLabel || raw.label,
      rulesCopy,
      raw.amount
    );
    const displayName = matchedRule?.merchantName?.trim() || cleanedName;
    const localCat = categorizeLocally({
      label: cleanedName,
      rawLabel: raw.rawLabel || raw.label,
      amount: raw.amount,
      mcc: raw.mcc,
      cache: rulesCopy,
        ownerNames,
    });

    const resolvedKey =
      raw.amount < 0 && isIncomeCategory(localCat.categoryKey)
        ? "autre"
        : localCat.categoryKey || "autre";
    const resolvedCat = CATEGORIES[resolvedKey].label;

    const tx: Transaction = {
      id: raw.id,
      name: displayName,
      rawName: raw.rawLabel,
      rawLabel: raw.rawLabel || raw.label,
      type: resolvedCat,
      categoryKey: resolvedKey,
      amount: raw.amount,
      date: raw.date,
      month: raw.month || raw.date.slice(0, 7),
      isSubscription: localCat.isSubscription,
      isRecurring: localCat.isSubscription,
      isInternalTransfer: localCat.isInternalTransfer,
      excludeFromSpending: localCat.excludeFromSpending ?? localCat.isInternalTransfer,
      excludeFromIncome: localCat.excludeFromIncome ?? localCat.isInternalTransfer,
      account: raw.account || cleanAspspLabel,
      accountId: raw.accountId || raw.bankAccountHash || raw.bankAccountUid || "courant",
      source: "bank",
      ...(raw.bankAccountUid ? { bankAccountUid: raw.bankAccountUid } : {}),
      ...(raw.bankAccountHash ? { bankAccountHash: raw.bankAccountHash } : {}),
      ...(raw.bankTransactionId ? { bankTransactionId: raw.bankTransactionId } : {}),
      ...(raw.entryReference ? { entryReference: raw.entryReference } : {}),
      ...(raw.mcc ? { mcc: raw.mcc } : {}),
      ...(raw.counterpartyName ? { counterpartyName: raw.counterpartyName } : {}),
      ...(raw.balanceAfterTransaction !== undefined
        ? { balanceAfterTransaction: raw.balanceAfterTransaction }
        : {}),
      importBatchId: `bank_${nowIso}`,
      updatedAt: nowIso,
    };

    candidateMapById.set(tx.id, tx);
    return tx;
  });

  // Mise à niveau et nettoyage des transactions existantes (suppression de "Mock ASPSP" et re-catégorisation des "Autre")
  const upgradedExisting: Transaction[] = baseExisting.map((ex) => {
    const matchingCandidate = candidateMapById.get(ex.id);
    const cleanedAccount =
      !ex.account || ex.account === "Mock ASPSP" || ex.account.toLowerCase().includes("mock")
        ? cleanAspspLabel
        : ex.account;

    const cleanedName =
      matchingCandidate?.name ||
      (ex.id.startsWith("eb_") ? cleanOpenBankingMerchantLabel(ex.rawName || ex.name, true) || ex.name : ex.name);

    const resolvedSource =
      ex.source ||
      (ex.id.startsWith("eb_") ? "bank" : /^(bourso|ca|ce|lcl|csv)_/i.test(ex.id) ? "csv" : undefined);

    const stableBatchId =
      ex.importBatchId ||
      (ex.updatedAt ? `legacy_${ex.updatedAt.slice(0, 16)}` : undefined);

    // Si la transaction existante était restée en "Autre" ou si son nom/compte/métadonnées ont évolué
    if (
      ex.type === "Autre" ||
      ex.account !== cleanedAccount ||
      ex.name !== cleanedName ||
      ex.source !== resolvedSource ||
      (matchingCandidate && (!ex.bankAccountHash || !ex.mcc || !ex.entryReference))
    ) {
      const localCat = categorizeLocally({
        label: cleanedName,
        rawLabel: ex.rawLabel || ex.rawName || ex.name,
        amount: ex.amount,
        mcc: ex.mcc || matchingCandidate?.mcc,
        cache: rulesCopy,
        ownerNames,
      });

      // Sans « Mes noms », une opération déjà neutralisée peut être un virement à soi-même :
      // elle reste neutre plutôt que de devenir une dépense « Proches ».
      const keepNeutral =
        Boolean(ex.isInternalTransfer) &&
        !(Array.isArray(ownerNames) && ownerNames.length > 0) &&
        !localCat.isInternalTransfer;
      const resolvedCategory =
        ex.type !== "Autre" ? ex.type : keepNeutral ? "Autre" : localCat.category || "Autre";
      const updated = applyCategoryToTransaction(
        {
          ...ex,
          name: cleanedName,
          account: cleanedAccount,
          source: resolvedSource,
          rawLabel:
            matchingCandidate?.rawLabel && matchingCandidate.rawLabel.length > (ex.rawLabel || "").length
              ? matchingCandidate.rawLabel
              : ex.rawLabel || ex.rawName || ex.name,
          ...(stableBatchId ? { importBatchId: stableBatchId } : {}),
          ...(matchingCandidate?.bankAccountHash && !ex.bankAccountHash ? { bankAccountHash: matchingCandidate.bankAccountHash } : {}),
          ...(matchingCandidate?.bankAccountUid && !ex.bankAccountUid ? { bankAccountUid: matchingCandidate.bankAccountUid } : {}),
          ...(matchingCandidate?.entryReference && !ex.entryReference ? { entryReference: matchingCandidate.entryReference } : {}),
          ...(matchingCandidate?.bankTransactionId && !ex.bankTransactionId ? { bankTransactionId: matchingCandidate.bankTransactionId } : {}),
          ...(matchingCandidate?.mcc && !ex.mcc ? { mcc: matchingCandidate.mcc } : {}),
          ...(matchingCandidate?.counterpartyName && !ex.counterpartyName ? { counterpartyName: matchingCandidate.counterpartyName } : {}),
          ...(matchingCandidate?.balanceAfterTransaction !== undefined && ex.balanceAfterTransaction === undefined
            ? { balanceAfterTransaction: matchingCandidate.balanceAfterTransaction }
            : {}),
        },
        resolvedCategory,
        nowIso
      );
      return updated;
    }

    return {
      ...ex,
      source: resolvedSource,
    };
  });

  // Déduplication par signature comptable et identifiant permanent Enable Banking (entry_reference + bankAccountHash).
  const freshSigCounts = new Map<string, number>();
  for (const tx of candidateTransactions) {
    const sig = buildDeduplicationSignature(tx.date, tx.amount, tx.name);
    freshSigCounts.set(sig, (freshSigCounts.get(sig) || 0) + 1);
  }
  const windowStart =
    historyStartDate ||
    (candidateTransactions.length > 0
      ? candidateTransactions.reduce((min, t) => (t.date < min ? t.date : min), candidateTransactions[0].date)
      : null);
  const candidateIds = new Set(candidateTransactions.map((t) => t.id));
  const isBankTx = (t: Transaction) => t.source === "bank" || t.id.startsWith("eb_");

  // Ordre de préférence : opérations avec entryReference, puis déjà catégorisées, puis ids encore valides
  const rank = (t: Transaction) =>
    (t.entryReference || t.bankTransactionId ? 0 : 4) +
    (t.type === "Autre" ? 2 : 0) +
    (candidateIds.has(t.id) ? 0 : 1);
  const ordered = [...upgradedExisting].sort((a, b) => rank(a) - rank(b));

  const keptSigCounts = new Map<string, number>();
  const keptExisting: Transaction[] = [];
  let removedDuplicatesCount = preClean.removedDuplicatesCount;
  for (const tx of ordered) {
    const sig = buildDeduplicationSignature(tx.date, tx.amount, tx.name);
    const kept = keptSigCounts.get(sig) || 0;
    const inWindow = windowStart !== null && tx.date >= windowStart;
    if (isBankTx(tx) && inWindow && kept >= Math.max(1, freshSigCounts.get(sig) || 0)) {
      removedDuplicatesCount++;
      continue;
    }
    keptSigCounts.set(sig, kept + 1);
    keptExisting.push(tx);
  }
  upgradedExisting.length = 0;
  upgradedExisting.push(...keptExisting);
  if (removedDuplicatesCount > 0) {
    console.log(`[BankPipeline] ${removedDuplicatesCount} doublon(s) historique(s) supprimé(s).`);
  }

  // Index des références bancaires permanentes existantes (indépendantes du uid de session)
  const buildPermanentRefKey = (t: Transaction): string | null => {
    const ref = (t.entryReference || t.bankTransactionId || "").trim();
    if (!ref) return null;
    return `${t.bankAccountHash || "default"}_${ref}_${Math.round(t.amount * 100)}`;
  };
  const existingByRefKey = new Map<string, number>();
  upgradedExisting.forEach((ex, idx) => {
    const key = buildPermanentRefKey(ex);
    if (key && !existingByRefKey.has(key)) {
      existingByRefKey.set(key, idx);
    }
  });

  // Les opérations entrantes ne sont ajoutées que si ni leur référence Enable Banking, ni leur id,
  // ni leur signature, ni un crédit/salaire dérivé à ±2 jours n'existe déjà.
  const existingIds = new Set<string>(upgradedExisting.map((t) => t.id));
  const existingSigCounts = new Map(keptSigCounts);

  const deduplicatedNew: Transaction[] = [];
  for (const tx of candidateTransactions) {
    // Priorité 1 : Appariement par référence Enable Banking permanente (entry_reference / bankTransactionId)
    const refKey = buildPermanentRefKey(tx);
    if (refKey && existingByRefKey.has(refKey)) {
      const exIdx = existingByRefKey.get(refKey)!;
      if (exIdx >= 0) {
        upgradedExisting[exIdx] = mergeRichTransactionMetadata(upgradedExisting[exIdx], tx);
      }
      continue;
    }

    // Priorité 2 : Appariement par ID strict
    if (existingIds.has(tx.id)) {
      continue;
    }

    // Priorité 3 : Appariement par signature comptable (date + montant signé + commerçant nettoyé)
    const sig = buildDeduplicationSignature(tx.date, tx.amount, tx.name);
    const count = existingSigCounts.get(sig) || 0;
    if (count > 0) {
      existingSigCounts.set(sig, count - 1);
      continue;
    }

    // Priorité 4 : Anti-doublon crédits/salaires (>= 10 €) en cas de dérive de booking_date ±2 jours ou libellé enrichi
    if (tx.amount >= 10) {
      const driftedIdx = upgradedExisting.findIndex((ex) => areLikelyDriftedCreditDuplicates(ex, tx));
      if (driftedIdx !== -1) {
        upgradedExisting[driftedIdx] = mergeRichTransactionMetadata(upgradedExisting[driftedIdx], tx);
        if (refKey) existingByRefKey.set(refKey, driftedIdx);
        continue;
      }
      const driftedNewIdx = deduplicatedNew.findIndex((added) => areLikelyDriftedCreditDuplicates(added, tx));
      if (driftedNewIdx !== -1) {
        deduplicatedNew[driftedNewIdx] = mergeRichTransactionMetadata(deduplicatedNew[driftedNewIdx], tx);
        continue;
      }
    }

    existingIds.add(tx.id);
    if (refKey) {
      existingByRefKey.set(refKey, -1);
    }
    deduplicatedNew.push(tx);
  }

  // Étape C (Appel IA) : uniquement sur les opérations non résolues ("Autre", hors virements internes)
  // Les doublons écartés par la déduplication ne sont JAMAIS envoyés à l'IA
  const orphans: AiOrphanItem[] = deduplicatedNew
    .filter((t) => t.type === "Autre" && !t.isInternalTransfer)
    .map((t) => ({
      id: t.id,
      label: t.name,
      rawLabel: t.rawLabel || t.rawName || t.name,
      amount: t.amount,
      mcc: t.mcc,
      counterpartyName: t.counterpartyName,
    }));

  // Si des opérations existantes issues de la banque étaient restées en "Autre" (hors virements internes), les réévaluer
  for (const ex of upgradedExisting) {
    if (
      ex.source === "bank" &&
      ex.type === "Autre" &&
      !ex.isInternalTransfer &&
      !orphans.some((o) => o.id === ex.id)
    ) {
      orphans.push({
        id: ex.id,
        label: ex.name,
        rawLabel: ex.rawLabel || ex.rawName || ex.name,
        amount: ex.amount,
        mcc: ex.mcc,
        counterpartyName: ex.counterpartyName,
      });
    }
  }

  const allCombined = [...deduplicatedNew, ...upgradedExisting];
  const categorizedLocallyCount = allCombined.length - orphans.length;
  console.log(
    `[BankPipeline] Étapes A & B (Regex + Règles) : ${categorizedLocallyCount}/${allCombined.length} opérations catégorisées, ${orphans.length} orpheline(s) "Autre".`
  );

  let aiCategories = new Map<string, string>();

  if (!skipAiEnrichment) {
    if (orphans.length === 0) {
    } else {
      try {
        if (aiCategorizer) {
          const totalBatches = Math.ceil(orphans.length / AI_BATCH_SIZE);

          // Traitement séquentiel par lots de 30 avec 1 réessai pour les lots en échec
          for (let i = 0; i < orphans.length; i += AI_BATCH_SIZE) {
            const batch = orphans.slice(i, i + AI_BATCH_SIZE);
            let batchMap: Map<string, string> | null = null;
            try {
              batchMap = await aiCategorizer(batch);
            } catch (err1) {
              console.warn(`[Bank AI] Échec du lot ${Math.floor(i / AI_BATCH_SIZE) + 1}, nouvel essai unique...`, err1);
              try {
                batchMap = await aiCategorizer(batch);
              } catch (err2) {
                console.error(`[Bank AI] Deuxième échec du lot ${Math.floor(i / AI_BATCH_SIZE) + 1}, abandon du lot.`, err2);
              }
            }

            if (batchMap) {
              for (const [id, cat] of batchMap.entries()) {
                const normalized = normalizeAiCategory(cat);
                if (normalized !== "Autre") {
                  aiCategories.set(id, normalized);
                }
              }
            }
          }

          const assignedCount = Array.from(aiCategories.values()).filter((c) => c && c !== "Autre").length;
          const remainingAutre = orphans.length - assignedCount;
        } else {
          aiCategories = await enrichOrphansWithGemini(orphans, rulesCopy);
        }
      } catch (aiErr: unknown) {
        console.error(
          "[Bank AI] Erreur lors de l'appel IA (importation préservée en 'Autre') :",
          aiErr
        );
        const remainingAutre = orphans.length - aiCategories.size;
      }
    }
  }

  if (aiCategories.size > 0) {
    const applyAiMap = (list: Transaction[]) => {
      for (let i = 0; i < list.length; i++) {
        const tx = list[i];
        if (tx.isInternalTransfer) continue;
        const newCat = aiCategories.get(tx.id);
        if (newCat && newCat !== "Autre") {
          // Garde-fou comptable : un débit ne peut jamais devenir "Revenus"
          if (tx.amount < 0 && isIncomeCategory(resolveCategoryKey(newCat))) continue;
          const updatedTx = applyCategoryToTransaction(tx, newCat, nowIso);
          list[i] = updatedTx;

          const canonicalMerchant =
            cleanOpenBankingMerchantLabel(updatedTx.name, true) ||
            cleanMerchantName(updatedTx.name) ||
            updatedTx.name;
          const existingRule = rulesCopy[canonicalMerchant] || rulesCopy[updatedTx.name];
          // Ne jamais écraser une règle manuelle définie par l'utilisateur
          if (existingRule?.source !== "user_manual") {
            rulesCopy[canonicalMerchant] = {
              categorie: newCat,
              isSubscription: Boolean(updatedTx.isSubscription),
              isInternalTransfer: Boolean(updatedTx.isInternalTransfer),
              excludeFromSpending: Boolean(updatedTx.excludeFromSpending),
              excludeFromIncome: Boolean(updatedTx.excludeFromIncome),
              direction: updatedTx.amount < 0 ? "debit" : "credit",
              source: "ai_suggested",
              updatedAt: nowIso,
            };
          }
        }
      }
    };

    applyAiMap(deduplicatedNew);
    applyAiMap(upgradedExisting);
  }

  const allMergedTransactions = [...deduplicatedNew, ...upgradedExisting].sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
  );
  flagInterAccountTransfers(allMergedTransactions, nowIso);

  return {
    candidateTransactions,
    deduplicatedNewTransactions: deduplicatedNew,
    allMergedTransactions,
    learningRules: rulesCopy,
    usedSandboxFallback,
    removedDuplicatesCount,
    purgedCsvCount,
    addedCount: deduplicatedNew.length,
  };
}

/**
 * Multi-comptes : un débit sur un sous-compte et un crédit du même montant sur un autre sous-compte
 * de la même liaison (à ±3 jours) constituent un virement interne (ex. courant -> livret), exclu des
 * dépenses et des revenus. Mutation en place des objets (partagés par référence avec les listes appelantes).
 */
export function flagInterAccountTransfers(list: Transaction[], nowIso: string): number {
  const DAY = 24 * 3600 * 1000;
  const getStableAccountKey = (t: Transaction) => (t.bankAccountHash || t.bankAccountUid || "").trim();
  const credits = list.filter((t) => getStableAccountKey(t) && t.amount > 0);
  const used = new Set<string>();
  let flagged = 0;
  for (const debit of list) {
    const debitAcc = getStableAccountKey(debit);
    if (!debitAcc || debit.amount >= 0) continue;
    const match = credits.find(
      (c) =>
        !used.has(c.id) &&
        getStableAccountKey(c) !== debitAcc &&
        Math.abs(c.amount + debit.amount) < 0.005 &&
        Math.abs(Date.parse(c.date) - Date.parse(debit.date)) <= 3 * DAY
    );
    if (!match) continue;
    used.add(match.id);
    for (const t of [debit, match]) {
      Object.assign(t, applyCategoryToTransaction(t, "Virement interne", nowIso));
    }
    flagged++;
  }
  return flagged;
}

/**
 * Recatégorise les opérations bancaires déjà en base classées « Autre » sans rappeler la banque.
 */
export async function recategorizeOrphanBankTransactions({
  transactions,
  learningRules = {},
  aiCategorizer,
  ownerNames,
}: {
  transactions: Transaction[];
  learningRules?: LearningRuleMap;
  aiCategorizer?: (items: Array<AiOrphanItem>) => Promise<Map<string, string>>;
  ownerNames?: readonly string[];
}): Promise<{
  updatedTransactions: Transaction[];
  recategorizedCount: number;
  learningRules: LearningRuleMap;
  aiAttemptedCount: number;
  remainingAutreCount: number;
  aiError?: string;
}> {
  const nowIso = new Date().toISOString();
  const rulesCopy: LearningRuleMap = { ...learningRules };
  const updatedTransactions = [...transactions];
  let recategorizedCount = 0;

  // 1. Identifier les opérations bancaires en « Autre »
  const orphanIndices: number[] = [];
  const orphanItems: Array<AiOrphanItem> = [];

  for (let i = 0; i < updatedTransactions.length; i++) {
    const tx = updatedTransactions[i];
    const isBank = tx.source === "bank" || tx.id.startsWith("eb_");
    const isLegacyPeerTransfer =
      tx.type === "Autre" &&
      isOutgoingPeerTransfer({
        label: tx.name,
        rawLabel: tx.rawLabel || tx.rawName,
        counterpartyName: tx.counterpartyName,
        amount: tx.amount,
        ownerNames,
      });
    // Sans « Mes noms », un virement neutralisé peut être un virement à soi-même : on le laisse.
    const hasOwnerNames = Array.isArray(ownerNames) && ownerNames.length > 0;
    if (
      isBank &&
      tx.type === "Autre" &&
      (!tx.isInternalTransfer || (isLegacyPeerTransfer && hasOwnerNames))
    ) {
      const cleaned = cleanOpenBankingMerchantLabel(tx.rawName || tx.name, true) || tx.name;
      const matchedRule = findLearnedRule(
        cleaned,
        tx.rawLabel || tx.rawName || tx.name,
        rulesCopy,
        tx.amount
      );
      const nextName = matchedRule?.merchantName?.trim() || cleaned;

      // Étape A & B : Règles locales + MCC + dictionnaire d'apprentissage
      const local = categorizeLocally({
        label: cleaned,
        rawLabel: tx.rawLabel || tx.rawName || tx.name,
        amount: tx.amount,
        mcc: tx.mcc,
        cache: rulesCopy,
        ownerNames,
      });

      if (local.category && local.category !== "Autre" && !(tx.amount < 0 && isIncomeCategory(resolveCategoryKey(local.category)))) {
        const updated = applyCategoryToTransaction(
          { ...tx, name: nextName },
          local.category,
          nowIso
        );
        updatedTransactions[i] = updated;
        recategorizedCount++;

        const canonicalKey =
          cleanOpenBankingMerchantLabel(updated.name, true) || cleanMerchantName(updated.name) || updated.name;
        if (rulesCopy[canonicalKey]?.source !== "user_manual") {
          rulesCopy[canonicalKey] = {
            categorie: local.category,
            isSubscription: Boolean(updated.isSubscription),
            isInternalTransfer: Boolean(updated.isInternalTransfer),
            excludeFromSpending: Boolean(updated.excludeFromSpending),
            excludeFromIncome: Boolean(updated.excludeFromIncome),
            direction: updated.amount < 0 ? "debit" : "credit",
            updatedAt: nowIso,
          };
        }
      } else {
        orphanIndices.push(i);
        orphanItems.push({
          id: tx.id,
          label: cleaned,
          rawLabel: tx.rawLabel || tx.rawName || tx.name,
          amount: tx.amount,
          mcc: tx.mcc,
          counterpartyName: tx.counterpartyName,
        });
      }
    }
  }

  // Étape C : Appel IA pour tout ce qui reste en « Autre »
  let aiMap = new Map<string, string>();
  let aiError: string | undefined;
  if (orphanItems.length === 0) {
  } else {
    try {
      if (aiCategorizer) {
        const totalBatches = Math.ceil(orphanItems.length / AI_BATCH_SIZE);

        for (let i = 0; i < orphanItems.length; i += AI_BATCH_SIZE) {
          const batch = orphanItems.slice(i, i + AI_BATCH_SIZE);
          let batchMap: Map<string, string> | null = null;
          try {
            batchMap = await aiCategorizer(batch);
          } catch (err1) {
            console.warn(`[Bank AI] Échec du lot ${Math.floor(i / AI_BATCH_SIZE) + 1}, nouvel essai unique...`, err1);
            try {
              batchMap = await aiCategorizer(batch);
            } catch (err2) {
              console.error(`[Bank AI] Deuxième échec du lot ${Math.floor(i / AI_BATCH_SIZE) + 1}, abandon du lot.`, err2);
              aiError = err2 instanceof Error ? err2.message : String(err2);
            }
          }

          if (batchMap) {
            for (const [id, cat] of batchMap.entries()) {
              const normalized = normalizeAiCategory(cat);
              if (normalized !== "Autre") {
                aiMap.set(id, normalized);
              }
            }
          }
        }

        const assignedCount = Array.from(aiMap.values()).filter((c) => c && c !== "Autre").length;
        const remainingAutre = orphanItems.length - assignedCount;
      } else {
        const enriched = await runGeminiOrphanEnrichment(orphanItems, rulesCopy);
        aiMap = enriched.map;
        aiError = enriched.aiError;
      }
    } catch (aiErr: unknown) {
      aiError = aiErr instanceof Error ? aiErr.message : String(aiErr);
      console.error("[Bank AI] Erreur lors de la catégorisation IA :", aiErr);
      const remainingAutre = orphanItems.length - aiMap.size;
    }
  }

  if (aiMap.size > 0) {
    for (const idx of orphanIndices) {
      const tx = updatedTransactions[idx];
      const newCat = aiMap.get(tx.id);
      if (newCat && newCat !== "Autre") {
        if (tx.amount < 0 && isIncomeCategory(resolveCategoryKey(newCat))) continue;
        const updated = applyCategoryToTransaction(tx, newCat, nowIso);
        updatedTransactions[idx] = updated;
        recategorizedCount++;

        const canonicalKey =
          cleanOpenBankingMerchantLabel(updated.name, true) || cleanMerchantName(updated.name) || updated.name;
        if (rulesCopy[canonicalKey]?.source !== "user_manual" && rulesCopy[updated.name]?.source !== "user_manual") {
          rulesCopy[canonicalKey] = {
            categorie: newCat,
            isSubscription: Boolean(updated.isSubscription),
            isInternalTransfer: Boolean(updated.isInternalTransfer),
            excludeFromSpending: Boolean(updated.excludeFromSpending),
            excludeFromIncome: Boolean(updated.excludeFromIncome),
            direction: updated.amount < 0 ? "debit" : "credit",
            source: "ai_suggested",
            updatedAt: nowIso,
          };
        }
      }
    }
  }

  const remainingAutreCount = updatedTransactions.filter(
    (t) => (t.source === "bank" || t.id.startsWith("eb_")) && t.type === "Autre"
  ).length;

  return {
    updatedTransactions,
    recategorizedCount,
    learningRules: rulesCopy,
    aiAttemptedCount: orphanItems.length,
    remainingAutreCount,
    ...(aiError ? { aiError } : {}),
  };
}

