/** Catégorisation IA (Gemini) des opérations orphelines : prompt, lots, reprises. */
import { GoogleGenAI } from "@google/genai";
import { categorizeLocally } from "../categorization";
import { OFFICIAL_CATEGORIES, getCategoryLabel, isIncomeCategory, resolveCategoryKey } from "../categories";
import { LearningRuleMap } from "../cloudSync";
import { cleanOpenBankingMerchantLabel } from "../enableBanking";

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

export async function callGeminiApi(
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

export function parseAiCategorizationResponse(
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

export async function processSingleBatchWithRetry(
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

export function buildFewShotSection(learningRules: LearningRuleMap): string {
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

export async function runGeminiOrphanEnrichment(
  orphans: Array<AiOrphanItem>,
  learningRules: LearningRuleMap = {}
): Promise<{ map: Map<string, string>; aiError?: string }> {
  const resultMap = new Map<string, string>();
  if (orphans.length === 0) {
    return { map: resultMap };
  }

  const totalBatches = Math.ceil(orphans.length / AI_BATCH_SIZE);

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

