import { GoogleGenAI } from "@google/genai";
import { categorizeLocally, findLearnedRule, isOutgoingPeerTransfer, normalizeText, cleanMerchantName } from "./categorization";
import {
  CATEGORIES,
  OFFICIAL_CATEGORIES,
  getCategoryLabel,
  isIncomeCategory,
  resolveCategoryKey,
} from "./categories";
import {
  AccountInfo,
  BankSessionInfo,
  RawTransaction,
  Transaction,
  isSubscriptionCategory,
  isInternalTransferCategory,
  isRegularisationCategory,
} from "./types";
import { LearningRuleMap } from "./cloudSync";
import {
  generateSandboxMockTransactions,
  cleanOpenBankingMerchantLabel,
  formatBankDisplayName,
  EnableBankingResolvedBalance,
  mapCashAccountType,
} from "./enableBanking";
import {
  resolveBankAccountDisplayName,
  isGenericBankAccountName,
} from "./bankFormatting";
import {
  sanitizeAndDeduplicateTransactions,
  isStrictRecurringSubscription,
  pickBestTransaction,
  purgeCsvTransactions,
  cleanDatabaseDuplicates,
  areLikelyDriftedCreditDuplicates,
  mergeRichTransactionMetadata,
} from "./bankDeduplication";

export { sanitizeAndDeduplicateTransactions, isStrictRecurringSubscription, pickBestTransaction };

export function normalizeAiCategory(aiCategory: string): string {
  const cleaned = (aiCategory || "").trim();
  const exactMatch = OFFICIAL_CATEGORIES.find(
    (c) => c.toLowerCase() === cleaned.toLowerCase()
  );
  if (exactMatch) return exactMatch;

  return getCategoryLabel(cleaned);
}

export const AI_BATCH_SIZE = 30;

export interface AiOrphanItem {
  id: string;
  label: string;
  rawLabel?: string;
  amount?: number;
  mcc?: string;
  counterpartyName?: string;
}

export function buildAiCategorizationPrompt(
  items: Array<AiOrphanItem>,
  fewShotSection: string = ""
): string {
  const operationsPayload = items.map((it) => {
    const raw = (it.rawLabel || it.label).trim();
    const cleaned = it.label.trim();
    return {
      id: it.id,
      rawLabel: raw,
      cleanedName: cleaned !== raw ? cleaned : undefined,
      counterpartyName: it.counterpartyName || undefined,
      mcc: it.mcc || undefined,
      amount: it.amount,
      direction:
        typeof it.amount === "number" ? (it.amount < 0 ? "DEBIT" : "CREDIT") : undefined,
    };
  });

  return `
Tu es un moteur FinTech expert de catégorisation bancaire française.
Pour chaque opération bancaire ci-dessous, déduis la catégorie exacte et pertinente à partir de son libellé brut d'origine (enseigne, type de paiement, informations de remittance, nom du tiers, code de transaction ou MCC), du sens (DEBIT / CREDIT) et du nom nettoyé en complément.
Tu dois n'utiliser "Autre" qu'en DERNIER RECOURS absolu.
Tu DOIS obligatoirement renvoyer une catégorie pour CHAQUE opération reçue, choisie STRICTEMENT parmi cette liste FINIE et exacte (et AUCUNE autre) :
${OFFICIAL_CATEGORIES.map((c) => `- ${c}`).join("\n")}
${fewShotSection}
Règles comptables impératives (sens DEBIT / CREDIT) :
- Une opération en DEBIT (amount < 0) ne doit JAMAIS être classée en "Revenus", "Revenus annexes" ou "Revenus exceptionnels".
- Les remboursements de santé (CPAM, Ameli, Sécurité sociale, mutuelle) doivent être classés en "Santé" (jamais en "Revenus").
- Les avoirs et remboursements commerçants en CREDIT (ex. "AVOIR ...", "REMBOURSEMENT ...", Zara, Amazon, Fnac, SNCF, Uber, Sephora, etc.) doivent OBLIGATOIREMENT être classés dans leur catégorie de dépense correspondante ("Shopping", "Transports", "Courses", "Restaurants & Sorties", "Logement", "Loisirs", "Santé", "Abonnements") et JAMAIS en "Revenus" (utilise "Autre" uniquement si l'enseigne est impossible à identifier).
- Les virements émis en DEBIT vers une personne physique / un ami ("VIR INST ...", "VIR SEPA ...", ex. "VIR INST CAMILLE MARTIN" — hors virements internes vers le titulaire du compte) sont des dépenses réelles : classe-les obligatoirement dans "Proches" (en respectant en priorité les préférences apprises de l'utilisateur si ce contact a déjà été reclassé).
- Les virements reçus de particuliers, amis, famille, Lydia, Wero, PayPal entre proches en CREDIT doivent être classés en "Autre" : l'utilisateur les rattache lui-même à la dépense d'origine (jamais en "Revenus").
- Les ventes d'occasion en CREDIT (Leboncoin, Vinted, Vestiaire Collective, Back Market, eBay) sont des "Revenus annexes".
- Les remboursements d'impôts (DGFIP, Trésor public), primes ponctuelles et cadeaux reçus en CREDIT sont des "Revenus exceptionnels".
- Seuls les salaires employeur, allocations CAF, CROUS, France Travail et intérêts de livrets sont "Revenus".

Règles d'association expertes :
- Supermarchés, hypermarchés, épiceries, supérettes, Picard, Monoprix, Coccinelle, U Express, Franprix, Carrefour, Leclerc, Lidl, Auchan, Intermarché, boulangeries -> "Courses"
- Restaurants, fast-foods, snacks, brasseries, cafés, bars, clubs, Deliveroo, Uber Eats, McDonald's, Burger King, Starbucks -> "Restaurants & Sorties"
- Virements émis vers des particuliers / amis (VIR INST / VIR SEPA à une personne physique, hors virements internes) -> "Proches"
- Cinémas, théâtres, spectacles, billetterie, Shotgun, concerts, musées, parcs, escape game, activités de loisirs -> "Loisirs"
- Boutiques de vêtements, mode, chaussures, maroquinerie, Galeries Lafayette (en DEBIT ou avoir), Zara, H&M, Sephora, beauté, Fnac, Amazon, Darty, tabac, presse -> "Shopping"
- Train, RATP, métro, SNCF, Navigo, Imagine R, TER, TGV, avion, péages, parkings, carburant, stations Total/BP/Shell, Uber, Bolt, taxi, trottinettes -> "Transports"
- Salle de sport, Basic-Fit, Fitness Park, abonnements récurrents streaming/musique, Netflix, Spotify, Disney+, Deezer, Uber One, forfaits mobiles/box, Bouygues, Orange, Free, SFR -> "Abonnements"
- Médecins, pharmacie, spécialistes, dentiste, optique, hôpital, laboratoires, Doctolib, Livi, Kry, soins médicaux, CPAM, Ameli, mutuelle -> "Santé"
- Loyer, électricité, EDF, Engie, TotalEnergies, gaz, eau, charges de copropriété, syndic, bricolage, Leroy Merlin, Castorama, Ikea, meubles -> "Logement"
- Salaires (virements employeur), allocations CAF, Pôle Emploi/France Travail, CROUS, aides de l'État, intérêts livrets -> "Revenus"
- Impôts sur le revenu, prélèvement à la source, taxe foncière, taxe d'habitation, URSSAF, amendes (ANTAI) en DEBIT -> "Impôts & taxes"
- Cotisation de carte bancaire, commissions d'intervention, agios, frais de tenue de compte, frais à l'étranger -> "Frais bancaires"
- Retraits d'espèces au distributeur (DAB, GAB, "RETRAIT") -> "Retraits"
- Virements internes, épargne ou opérations impossibles à déduire -> "Autre"

Opérations à catégoriser (avec ID, libellé brut d'origine, MCC, tiers, montant et sens) :
${JSON.stringify(operationsPayload, null, 2)}

Réponds STRICTEMENT sous la forme d'un tableau JSON brut valide, sans balises Markdown ni texte additionnel :
[
  { "id": "...", "category": "..." }
]
`.trim();
}

async function callGeminiApi(
  ai: GoogleGenAI,
  prompt: string,
  timeoutMs: number = 8000
): Promise<string> {
  const candidateModels = [
    "gemini-3.5-flash-lite",
    "gemini-3.8-flash",
    "gemini-flash-latest",
    "gemini-flash-lite-latest",
  ];

  for (const model of candidateModels) {
    try {
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error(`Timeout IA modèle ${model} (${timeoutMs}ms)`)), timeoutMs)
      );
      const response = await Promise.race([
        ai.models.generateContent({
          model,
          contents: prompt,
          config: { responseMimeType: "application/json" },
        }),
        timeoutPromise,
      ]);
      if (response.text) {
        return response.text;
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[BankPipeline AI] Modèle ${model} indisponible, test du suivant...`, msg);
    }
  }

  throw new Error("Tous les modèles Gemini ont échoué ou ont expiré.");
}

function parseAiCategorizationResponse(
  responseText: string
): Array<{ id: string; category: string }> {
  const cleaned = responseText.replace(/```json/gi, "").replace(/```/g, "").trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    const firstBracket = cleaned.indexOf("[");
    const lastBracket = cleaned.lastIndexOf("]");
    if (firstBracket !== -1 && lastBracket > firstBracket) {
      try {
        parsed = JSON.parse(cleaned.slice(firstBracket, lastBracket + 1));
      } catch {
        parsed = null;
      }
    }
  }

  const results: Array<{ id: string; category: string }> = [];
  if (Array.isArray(parsed)) {
    for (const item of parsed) {
      if (item && typeof item === "object" && "id" in item) {
        const id = String((item as { id: unknown }).id);
        const cat = normalizeAiCategory(String((item as { category?: unknown }).category || ""));
        results.push({ id, category: cat });
      }
    }
  }
  return results;
}

async function processSingleBatchWithRetry(
  ai: GoogleGenAI,
  batch: Array<AiOrphanItem>,
  fewShotSection: string
): Promise<{ batchMap: Map<string, string>; batchError?: string }> {
  const batchMap = new Map<string, string>();
  if (batch.length === 0) return { batchMap };

  const prompt = buildAiCategorizationPrompt(batch, fewShotSection);

  // Tentative 1 pour le lot complet
  let responseText: string | null = null;
  try {
    responseText = await callGeminiApi(ai, prompt);
  } catch (err1) {
    console.warn("[Bank AI] Échec du lot IA, nouvel essai unique...", err1);
    try {
      // Réessai du lot en échec une fois
      responseText = await callGeminiApi(ai, prompt);
    } catch (err2) {
      const msg = err2 instanceof Error ? err2.message : String(err2);
      console.error("[Bank AI] Deuxième échec du lot IA, abandon du lot.", err2);
      return { batchMap, batchError: msg };
    }
  }

  if (responseText) {
    const parsedItems = parseAiCategorizationResponse(responseText);
    for (const item of parsedItems) {
      if (item.category && item.category !== "Autre") {
        batchMap.set(item.id, item.category);
      }
    }
  }

  // Vérification que la réponse contient une catégorie pour chaque opération envoyée
  // Relance seulement celles qui manquent
  const missingItems = batch.filter((item) => !batchMap.has(item.id));
  if (missingItems.length > 0 && missingItems.length < batch.length) {
    try {
      const missingPrompt = buildAiCategorizationPrompt(missingItems, fewShotSection);
      const retryText = await callGeminiApi(ai, missingPrompt, 5000);
      if (retryText) {
        const retryParsed = parseAiCategorizationResponse(retryText);
        for (const item of retryParsed) {
          if (item.category && item.category !== "Autre") {
            batchMap.set(item.id, item.category);
          }
        }
      }
    } catch (retryMissingErr) {
      console.warn("[Bank AI] Erreur lors de la relance des opérations manquantes :", retryMissingErr);
    }
  }

  return { batchMap };
}

function buildFewShotSection(learningRules: LearningRuleMap): string {
  // Priorité aux règles manuelles utilisateur, puis aux plus récentes (10 max),
  // avec libellés normalisés sur le registre officiel Krona.
  const sortedRecentRules = Object.entries(learningRules)
    .map(([key, val]) => {
      const rawCat = val?.categorie || (val as { category?: string } | null)?.category || "";
      const canonicalCat = rawCat ? getCategoryLabel(rawCat) : "";
      const updatedAt = val?.updatedAt ? Date.parse(val.updatedAt) : 0;
      const isManual = val?.source === "user_manual" ? 1 : 0;
      return { key: key.trim(), category: canonicalCat, updatedAt, isManual };
    })
    .filter((r) => r.key.length > 0 && r.category && r.category !== "Autre")
    .sort((a, b) => (b.isManual - a.isManual) || (b.updatedAt - a.updatedAt))
    .slice(0, 10);

  if (sortedRecentRules.length === 0) return "";

  return `
Règles apprises et préférences récentes de cet utilisateur (à respecter et imiter en priorité pour tes déductions) :
${sortedRecentRules.map((r) => `- "${r.key}" -> "${r.category}"`).join("\n")}
`;
}

async function runGeminiOrphanEnrichment(
  orphans: Array<AiOrphanItem>,
  learningRules: LearningRuleMap = {}
): Promise<{ map: Map<string, string>; aiError?: string }> {
  const resultMap = new Map<string, string>();
  if (orphans.length === 0) {
    console.log("[Bank AI] Nombre d'opérations envoyées à l'IA : 0");
    console.log("[Bank AI] Nombre de lots : 0");
    console.log("[Bank AI] Nombre de catégories attribuées : 0");
    console.log("[Bank AI] Nombre restant en « Autre » : 0");
    return { map: resultMap };
  }

  const totalBatches = Math.ceil(orphans.length / AI_BATCH_SIZE);
  console.log(`[BankPipeline AI] Transactions envoyées à l'IA : ${orphans.length}`);
  console.log(`[Bank AI] Nombre d'opérations envoyées à l'IA : ${orphans.length}`);
  console.log(`[Bank AI] Nombre de lots : ${totalBatches}`);

  const fewShotSection = buildFewShotSection(learningRules);

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.warn("[BankPipeline AI] GEMINI_API_KEY absente, exécution du moteur heuristique de secours.");
    for (const item of orphans) {
      const cleaned = cleanOpenBankingMerchantLabel(item.label, true);
      const local = categorizeLocally({
        label: cleaned || item.label,
        rawLabel: item.rawLabel || item.label,
        amount: item.amount ?? 0,
        mcc: item.mcc,
        cache: learningRules,
      });
      if (local.category && local.category !== "Autre") {
        if ((item.amount ?? 0) < 0 && isIncomeCategory(resolveCategoryKey(local.category))) continue;
        resultMap.set(item.id, local.category);
      }
    }
    const assignedCount = resultMap.size;
    const remainingAutre = orphans.length - assignedCount;
    console.log(`[BankPipeline AI] Catégories attribuées par l'IA : ${assignedCount}`);
    console.log(`[Bank AI] Nombre de catégories attribuées : ${assignedCount}`);
    console.log(`[Bank AI] Nombre restant en « Autre » : ${remainingAutre}`);
    return {
      map: resultMap,
      aiError: "Clé API Gemini (GEMINI_API_KEY) absente côté serveur.",
    };
  }

  const ai = new GoogleGenAI({ apiKey });
  let failedBatches = 0;
  let lastBatchError: string | undefined;

  // Traite les opérations par lots de taille AI_BATCH_SIZE (30), l'un après l'autre
  for (let i = 0; i < orphans.length; i += AI_BATCH_SIZE) {
    const batch = orphans.slice(i, i + AI_BATCH_SIZE);
    const { batchMap, batchError } = await processSingleBatchWithRetry(ai, batch, fewShotSection);
    if (batchError) {
      failedBatches++;
      lastBatchError = batchError;
    }
    for (const [id, cat] of batchMap.entries()) {
      const srcItem = batch.find((b) => b.id === id);
      if (srcItem && typeof srcItem.amount === "number" && srcItem.amount < 0 && isIncomeCategory(resolveCategoryKey(cat))) {
        continue;
      }
      resultMap.set(id, cat);
    }
  }

  // Fallback local complémentaire pour toute opération non résolue par l'IA
  for (const item of orphans) {
    if (!resultMap.has(item.id)) {
      const cleaned = cleanOpenBankingMerchantLabel(item.label, true);
      const local = categorizeLocally({
        label: cleaned || item.label,
        rawLabel: item.rawLabel || item.label,
        amount: item.amount ?? 0,
        mcc: item.mcc,
        cache: learningRules,
      });
      if (local.category && local.category !== "Autre") {
        if ((item.amount ?? 0) < 0 && isIncomeCategory(resolveCategoryKey(local.category))) continue;
        resultMap.set(item.id, local.category);
      }
    }
  }

  const assignedCount = Array.from(resultMap.values()).filter((c) => c && c !== "Autre").length;
  const remainingAutre = orphans.length - assignedCount;
  console.log(`[BankPipeline AI] Catégories attribuées par l'IA : ${assignedCount}`);
  console.log(`[Bank AI] Nombre de catégories attribuées : ${assignedCount}`);
  console.log(`[Bank AI] Nombre restant en « Autre » : ${remainingAutre}`);

  return {
    map: resultMap,
    ...(failedBatches === totalBatches && lastBatchError
      ? { aiError: `Erreur API Gemini : ${lastBatchError}` }
      : {}),
  };
}

export async function enrichOrphansWithGemini(
  orphans: Array<AiOrphanItem>,
  learningRules: LearningRuleMap = {}
): Promise<Map<string, string>> {
  const { map } = await runGeminiOrphanEnrichment(orphans, learningRules);
  return map;
}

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

  console.log(
    `[BankPipeline] Démarrage du pipeline : ${effectiveRaw.length} opérations entrantes, ${baseExisting.length} existantes` +
      (purgedCsvCount > 0 ? ` (${purgedCsvCount} CSV purgées).` : ".")
  );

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
      console.log(`[BankPipeline AI] Transactions envoyées à l'IA : 0`);
      console.log(`[Bank AI] Nombre d'opérations envoyées à l'IA : 0`);
      console.log(`[Bank AI] Nombre de lots : 0`);
      console.log(`[Bank AI] Nombre de catégories attribuées : 0`);
      console.log(`[Bank AI] Nombre restant en « Autre » : 0`);
    } else {
      try {
        if (aiCategorizer) {
          const totalBatches = Math.ceil(orphans.length / AI_BATCH_SIZE);
          console.log(`[BankPipeline AI] Transactions envoyées à l'IA : ${orphans.length}`);
          console.log(`[Bank AI] Nombre d'opérations envoyées à l'IA : ${orphans.length}`);
          console.log(`[Bank AI] Nombre de lots : ${totalBatches}`);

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
          console.log(`[BankPipeline AI] Catégories attribuées par l'IA : ${assignedCount}`);
          console.log(`[Bank AI] Nombre de catégories attribuées : ${assignedCount}`);
          console.log(`[Bank AI] Nombre restant en « Autre » : ${remainingAutre}`);
        } else {
          aiCategories = await enrichOrphansWithGemini(orphans, rulesCopy);
        }
      } catch (aiErr: unknown) {
        console.error(
          "[Bank AI] Erreur lors de l'appel IA (importation préservée en 'Autre') :",
          aiErr
        );
        const remainingAutre = orphans.length - aiCategories.size;
        console.log(`[Bank AI] Nombre de catégories attribuées : ${aiCategories.size}`);
        console.log(`[Bank AI] Nombre restant en « Autre » : ${remainingAutre}`);
      }
    }
  } else {
    console.log(
      `[BankPipeline AI] Enrichissement IA ignoré côté serveur (délégué au client) : ${orphans.length} orpheline(s) transmise(s).`
    );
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
    console.log(`[Bank AI] Nombre d'opérations envoyées à l'IA : 0`);
    console.log(`[Bank AI] Nombre de lots : 0`);
    console.log(`[Bank AI] Nombre de catégories attribuées : 0`);
    console.log(`[Bank AI] Nombre restant en « Autre » : 0`);
  } else {
    try {
      if (aiCategorizer) {
        const totalBatches = Math.ceil(orphanItems.length / AI_BATCH_SIZE);
        console.log(`[Bank AI] Nombre d'opérations envoyées à l'IA : ${orphanItems.length}`);
        console.log(`[Bank AI] Nombre de lots : ${totalBatches}`);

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
        console.log(`[Bank AI] Nombre de catégories attribuées : ${assignedCount}`);
        console.log(`[Bank AI] Nombre restant en « Autre » : ${remainingAutre}`);
      } else {
        const enriched = await runGeminiOrphanEnrichment(orphanItems, rulesCopy);
        aiMap = enriched.map;
        aiError = enriched.aiError;
      }
    } catch (aiErr: unknown) {
      aiError = aiErr instanceof Error ? aiErr.message : String(aiErr);
      console.error("[Bank AI] Erreur lors de la catégorisation IA :", aiErr);
      const remainingAutre = orphanItems.length - aiMap.size;
      console.log(`[Bank AI] Nombre de catégories attribuées : ${aiMap.size}`);
      console.log(`[Bank AI] Nombre restant en « Autre » : ${remainingAutre}`);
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

function resolveAccountBankBrand(aspspLabel: string): AccountInfo["bank"] {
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
