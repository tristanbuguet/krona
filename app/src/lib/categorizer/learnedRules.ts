/** Règles apprises de l'utilisateur et rapprochement par commerçant. */
import { CATEGORIES, CategoryKey, EXPENSE_CATEGORY_KEYS, isIncomeCategory, resolveCategoryKey } from "../categories";
import { LearningRuleItem, LearningRuleMap } from "../types";
import { normalizeText, cleanMerchantName } from "./text";

export const GENERIC_RULE_WORDS = new Set([
  "virement",
  "vir",
  "prelevement",
  "prlv",
  "carte",
  "cb",
  "paiement",
  "retrait",
  "cheque",
  "frais",
  "operation",
  "boursobank",
  "boursorama",
  "sepa",
]);

export const SPENDING_ONLY_KEYS = new Set<CategoryKey>(
  EXPENSE_CATEGORY_KEYS.filter((k) => k !== "autre")
);

export function ruleMatchesDirectionAndContext(
  rule: LearningRuleItem | undefined | null,
  label: string,
  rawLabel?: string,
  amount?: number
): boolean {
  if (!rule) return false;
  const cat = rule.categorie || (rule as { category?: string }).category || "";
  if (!cat) return false;
  if (amount === undefined || amount === 0) return true;

  const txDir = amount < 0 ? "debit" : "credit";
  if (rule.direction && rule.direction !== txDir) {
    return false;
  }

  const resolvedKey = resolveCategoryKey(cat);

  if (amount < 0 && isIncomeCategory(resolvedKey)) {
    return false;
  }
  if (amount > 0 && SPENDING_ONLY_KEYS.has(resolvedKey)) {
    const combined = normalizeText(`${label} ${rawLabel || ""}`);
    if (/\b(galeries|salaire|paie|paye|employeur|remuneration|caf|crous|france travail|pole emploi)\b/.test(combined)) {
      return false;
    }
  }
  return true;
}

/**
 * Recherche une règle d'apprentissage utilisateur correspondant à une opération.
 */
export function findLearnedRule(
  label: string,
  rawLabel?: string,
  cache?: LearningRuleMap,
  amount?: number
): LearningRuleItem | null {
  if (!cache || typeof cache !== "object" || Object.keys(cache).length === 0) {
    return null;
  }

  const cleanLabel = cleanMerchantName(label);
  const cleanRaw = rawLabel ? cleanMerchantName(rawLabel) : "";
  const normLabel = normalizeText(label);
  const normClean = normalizeText(cleanLabel);
  const normRaw = normalizeText(rawLabel || "");
  const normRawClean = normalizeText(cleanRaw);

  const stripStoreNoise = (s: string) =>
    s
      .replace(/[*_]+/g, " ")
      .replace(/\s+(?:(?:sc|mag|magasin|n[°o]|no\.?)\s*)?\d{1,5}\s*$/i, "")
      .replace(/\s+\d+$/, "")
      .replace(/\s+/g, " ")
      .trim();

  const stemLabel = stripStoreNoise(normLabel);
  const stemClean = stripStoreNoise(normClean);

  const candidateDirectKeys = [
    cleanLabel,
    label,
    normClean,
    normLabel,
    stemClean,
    stemLabel,
    cleanRaw,
    rawLabel,
    normRawClean,
    normRaw,
  ].filter((k): k is string => Boolean(k));

  for (const key of candidateDirectKeys) {
    const direct = cache[key];
    if (direct && ruleMatchesDirectionAndContext(direct, label, rawLabel, amount)) {
      return direct;
    }
  }

  for (const [ruleKey, ruleVal] of Object.entries(cache)) {
    if (!ruleVal || !ruleMatchesDirectionAndContext(ruleVal, label, rawLabel, amount)) continue;
    const cleanKey = cleanMerchantName(ruleKey);
    const normKey = normalizeText(ruleKey).replace(/[*_]+/g, " ").replace(/\s+/g, " ").trim();
    const normCleanKey = normalizeText(cleanKey).replace(/[*_]+/g, " ").replace(/\s+/g, " ").trim();
    const stemKey = stripStoreNoise(normKey);
    const stemCleanKey = stripStoreNoise(normCleanKey);

    const targets = [normClean, normLabel, stemClean, stemLabel].filter(Boolean);
    const keys = [normCleanKey, normKey, stemCleanKey, stemKey].filter(
      (k) => Boolean(k) && !GENERIC_RULE_WORDS.has(k)
    );

    let matched = false;
    for (const t of targets) {
      for (const k of keys) {
        if (
          k === t ||
          (k.length >= 4 && t.startsWith(`${k} `)) ||
          (t.length >= 4 && !GENERIC_RULE_WORDS.has(t) && k.startsWith(`${t} `))
        ) {
          matched = true;
          break;
        }
      }
      if (matched) break;
    }

    if (matched) {
      return ruleVal;
    }
  }

  return null;
}

export function stripStoreNoiseForMatch(value: string): string {
  return value
    .replace(/[*_]+/g, " ")
    .replace(/\s+(?:(?:sc|mag|magasin|n[°o]|no\.?)\s*)?\d{1,5}\s*$/i, "")
    .replace(/\s+\d+$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function isGenericMerchantSlug(slug: string): boolean {
  if (!slug || slug.length < 3 || GENERIC_RULE_WORDS.has(slug) || slug === "inconnu") {
    return true;
  }
  const tokens = slug.split(/\s+/).filter(Boolean);
  return tokens.length > 0 && tokens.every((t) => GENERIC_RULE_WORDS.has(t) || /^\d+$/.test(t));
}

/**
 * Extrait les empreintes normalisées (non génériques) d'un commerçant pour relier
 * de manière sûre plusieurs opérations d'une même enseigne sans faux positifs.
 */
export function extractMerchantMatchStems(name?: string, rawLabel?: string): string[] {
  const sources = [name, rawLabel].filter((v): v is string => Boolean(v && v.trim()));
  const stems = new Set<string>();
  for (const raw of sources) {
    const cleaned = cleanMerchantName(raw);
    for (const candidate of [raw, cleaned]) {
      const norm = normalizeText(candidate).replace(/[*_]+/g, " ").replace(/\s+/g, " ").trim();
      const stripped = stripStoreNoiseForMatch(norm);
      for (const s of [norm, stripped]) {
        if (!isGenericMerchantSlug(s)) {
          stems.add(s);
        }
      }
    }
  }
  return Array.from(stems);
}

/**
 * Retourne les identifiants de toutes les transactions partageant la même enseigne
 * et le même sens (débit/crédit) que l'opération cible.
 */
export function findMatchingMerchantTransactionIds<
  T extends { id: string; name: string; rawName?: string; rawLabel?: string; amount: number }
>(targetTx: T, transactions: readonly T[]): string[] {
  const targetStems = extractMerchantMatchStems(
    targetTx.name,
    targetTx.rawLabel || targetTx.rawName
  );
  if (targetStems.length === 0) {
    return [targetTx.id];
  }

  const targetStemSet = new Set(targetStems);
  const isTargetDebit = targetTx.amount < 0;
  const matchedIds = new Set<string>([targetTx.id]);

  for (const tx of transactions) {
    if (tx.id === targetTx.id) continue;
    if ((tx.amount < 0) !== isTargetDebit) continue;
    const txStems = extractMerchantMatchStems(tx.name, tx.rawLabel || tx.rawName);
    if (txStems.some((stem) => targetStemSet.has(stem))) {
      matchedIds.add(tx.id);
    }
  }

  return Array.from(matchedIds);
}

/**
 * Construit les entrées `learningRules` issues d'une correction manuelle utilisateur,
 * indexées à la fois sur le libellé d'origine et sur le nom nettoyé choisi.
 */
export function buildManualLearningRulesForCorrection({
  originalName,
  originalRawLabel,
  nextMerchantName,
  categoryKey,
  amount,
  nowIso,
}: {
  originalName: string;
  originalRawLabel?: string;
  nextMerchantName: string;
  categoryKey: CategoryKey;
  amount: number;
  nowIso: string;
}): LearningRuleMap {
  const resolvedKey: CategoryKey =
    amount < 0 && isIncomeCategory(categoryKey) ? "autre" : categoryKey;
  const label = CATEGORIES[resolvedKey].label;
  const isSub = resolvedKey === "abonnements";
  const direction: "debit" | "credit" = amount < 0 ? "debit" : "credit";

  const ruleEntry: LearningRuleItem = {
    categorie: label,
    merchantName: nextMerchantName,
    isSubscription: isSub,
    isInternalTransfer: false,
    excludeFromSpending: false,
    excludeFromIncome: false,
    direction,
    source: "user_manual",
    updatedAt: nowIso,
  };

  const ruleKeys = new Set<string>();
  const cleanedRaw = originalRawLabel ? cleanMerchantName(originalRawLabel) : "";
  const cleanedOrig = originalName ? cleanMerchantName(originalName) : "";

  for (const candidate of [nextMerchantName, originalName, cleanedOrig, cleanedRaw]) {
    const trimmed = (candidate || "").trim();
    const strippedRaw = stripStoreNoiseForMatch(trimmed);
    for (const variant of [trimmed, strippedRaw]) {
      const norm = stripStoreNoiseForMatch(
        normalizeText(variant).replace(/[*_]+/g, " ").replace(/\s+/g, " ").trim()
      );
      if (variant && !isGenericMerchantSlug(norm)) {
        ruleKeys.add(variant);
      }
    }
  }

  // Toujours conserver au moins le nom choisi par l'utilisateur si non vide
  if (ruleKeys.size === 0 && nextMerchantName.trim()) {
    ruleKeys.add(nextMerchantName.trim());
  }

  const rules: LearningRuleMap = {};
  for (const key of ruleKeys) {
    rules[key] = { ...ruleEntry };
  }
  return rules;
}
