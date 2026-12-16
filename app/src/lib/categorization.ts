import { matchesOwnerName } from "./ownerNames";
import {
  CATEGORIES,
  CategoryKey,
  EXPENSE_CATEGORY_KEYS,
  OFFICIAL_CATEGORIES,
  OfficialCategory,
  getCategoryLabel,
  isIncomeCategory,
  resolveCategoryKey,
} from "./categories";
import {
  isSubscriptionCategory,
  isInternalTransferCategory,
  isNeutralRegularisationLabel,
  isRegularisationCategory,
  LearningRuleItem,
  LearningRuleMap,
} from "./types";

export type { OfficialCategory };

export interface CategorizationResult {
  category: OfficialCategory;
  categoryKey: CategoryKey;
  isSubscription: boolean;
  isInternalTransfer: boolean;
  excludeFromSpending?: boolean;
  excludeFromIncome?: boolean;
}

function makeResult(
  key: CategoryKey,
  opts: {
    isSubscription?: boolean;
    isInternalTransfer?: boolean;
    excludeFromSpending?: boolean;
    excludeFromIncome?: boolean;
  } = {}
): CategorizationResult {
  return {
    category: CATEGORIES[key].label as OfficialCategory,
    categoryKey: key,
    isSubscription: Boolean(opts.isSubscription),
    isInternalTransfer: Boolean(opts.isInternalTransfer),
    excludeFromSpending: opts.excludeFromSpending,
    excludeFromIncome: opts.excludeFromIncome,
  };
}

const PEER_TRANSFER_INTERNAL_KEYWORDS_RX =
  /\b(livret|ldds|pea|epargne|virement\s+interne|transfert\s+interne|comptes?\s+a\s+comptes?|mouvements?\s+internes?|regularisation|ajustement)\b|bourso\+/i;

const PEER_TRANSFER_ENTITY_BLOCKLIST_RX =
  /\b(sarl|sas|sasu|eurl|sci|scp|association|asso|syndic|copropriete|copro|edf|engie|veolia|suez|impots|tresor|dgfip|caf|urssaf|ameli|cpam|mutuelle|assurance|loyer|bailleur|agence|immobilier|foncia|nexity|citya|orange|free|sfr|bouygues|amazon|paypal|stripe|boursorama|boursobank|revolut|trade\s*republic|bnp|credit\s+agricole|societe\s+generale|caisse\s+d\s*epargne|lcl|banque|poste|sncf|ratp|uber|carrefour|leclerc|auchan|monoprix|franprix|picard)\b/i;

const PEER_TRANSFER_PREFIX_RX =
  /^(?:vir(?:ement)?\s+(?:sepa\s+)?(?:inst(?:antane)?|emis|vers|pour)|vir(?:ement)?\s+sepa|vir\s+inst)\b/i;

/**
 * Détecte un virement sortant (VIR INST / VIR SEPA négatif) adressé à une personne physique
 * (hors virements internes vers le titulaire, réglage « Mes noms », ou comptes d'épargne).
 */
export function isOutgoingPeerTransfer({
  label,
  rawLabel,
  counterpartyName,
  amount,
  ownerNames,
}: {
  label?: string;
  rawLabel?: string;
  counterpartyName?: string;
  amount: number;
  ownerNames?: readonly string[];
}): boolean {
  if (typeof amount !== "number" || amount >= 0) return false;
  if (matchesOwnerName(`${label || ""} ${rawLabel || ""} ${counterpartyName || ""}`, ownerNames, amount)) {
    return false;
  }

  const combined = normalizeText(`${label || ""} ${rawLabel || ""} ${counterpartyName || ""}`)
    .replace(/[*_/|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!combined) return false;

  if (PEER_TRANSFER_INTERNAL_KEYWORDS_RX.test(combined)) return false;
  if (PEER_TRANSFER_ENTITY_BLOCKLIST_RX.test(combined)) return false;

  const rawNorm = normalizeText(rawLabel || label || "").replace(/\s+/g, " ").trim();
  const labelNorm = normalizeText(label || "").replace(/\s+/g, " ").trim();
  const hasTransferPrefix =
    PEER_TRANSFER_PREFIX_RX.test(rawNorm) ||
    PEER_TRANSFER_PREFIX_RX.test(labelNorm) ||
    /\b(vir\s+inst|vir\s+sepa|virement\s+(?:sepa|instantane|emis))\b/i.test(combined);
  if (!hasTransferPrefix) return false;

  const cleanedCandidate = normalizeText(
    counterpartyName || cleanMerchantName(rawLabel || label || "")
  )
    .replace(/^(?:m|mme|mr|mlle)\.?\s+/i, "")
    // « VIR INST CLAIRE MARTIN Virement de <émetteur> » : seul le bénéficiaire compte.
    .replace(/\s+(?:virement|vir)\s+(?:de|depuis)\s+.*$/i, "")
    .replace(/[^a-z\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleanedCandidate) return false;
  if (PEER_TRANSFER_INTERNAL_KEYWORDS_RX.test(cleanedCandidate)) return false;
  if (PEER_TRANSFER_ENTITY_BLOCKLIST_RX.test(cleanedCandidate)) return false;

  const words = cleanedCandidate
    .split(" ")
    .filter((w) => w.length >= 2 && /^[a-z]+(?:-[a-z]+)*$/.test(w));

  return words.length >= 2 && words.length <= 5;
}

/**
 * Normalise une chaîne pour une comparaison insensible à la casse et aux accents.
 */
export function normalizeText(str: string): string {
  if (!str) return "";
  return str
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

/**
 * Nettoyage approfondi du nom de commerçant / libellé :
 * - Supprime les préfixes bancaires courants (cartes, virements, prélèvements)
 * - Supprime les dates internes (04/10, etc.) et identifiants techniques
 * - Gère les retours à la ligne internes
 * - Met en forme avec une casse propre (Title Case)
 */
export function cleanMerchantName(rawLabel: string): string {
  if (!rawLabel) return "Inconnu";

  let name = rawLabel.replace(/[\r\n\t]+/g, " ");
  name = name.toUpperCase();

  const prefixRegexes = [
    /^(PAIEMENT\s+PAR\s+CARTE|PAIEMENT\s+CARTE|PAIEMENT\s+CB|ACHAT\s+CB|ACHAT\s+CARTE|CB\*)(\s+(DU\s+)?\d{1,2}[\/\-]\d{1,2}([\/\-]\d{2,4})?)?(\s+\d{1,2}[hH:]\d{2})?\s+/i,
    /^(CARTE\s+(DU\s+)?(X\d{4}\s+\d{1,2}[\/\-]\d{1,2}([\/\-]\d{2,4})?|X\d{4}|(N[°O]?|NUM[EÉ]RO)\s*\d+\s+\d{1,2}[\/\-]\d{1,2}([\/\-]\d{2,4})?|(N[°O]?|NUM[EÉ]RO)\s*\d+|\d{1,2}[\/\-]\d{1,2}([\/\-]\d{2,4})?))\s+/i,
    /^CARTE(?:\s+(?:DU|DE))?(?:\s+(?:N[°O]?|NUM[EÉ]RO)\s*\d+)?(?:\s+X\d{4})?(?:\s+\d{1,2}[\/\-]\d{1,2}(?:[\/\-]\d{2,4})?)?(?:\s+\d{1,2}[hH:]\d{2})?\s+/i,
    /^CB\s+(?:\d{1,2}[\/\-]\d{1,2}(?:[\/\-]\d{2,4})?\s+)?/i,
    /^(VIR(EMENT)?\s+)?(SEPA\s+)?(RECU|EMIS|INST(ANTAN[EÉ])?)(\s+(DE|POUR|VERS|EN\s+VOTRE\s+FAVEUR\s+(DE\s+)?))?\s+/i,
    /^(VIR(EMENT)?\s+SEPA|VIR(EMENT)?\s+EN\s+VOTRE\s+FAVEUR(\s+DE)?|VIR(EMENT)?\s+RECU(\s+DE)?|VIR(EMENT)?\s+EMIS(\s+(POUR|VERS))?|VIR(EMENT)?\s+(DE|VERS))\s+/i,
    /^(PRLV\s+SEPA\s+(DE\s+)?|PRLV\s+DE\s+|PRLV\s+|PRELEVEMENT\s+SEPA\s+(DE\s+)?|PRELEVEMENT\s+DE\s+|PRELEVEMENT\s+)/i,
    /^(RETRAIT\s+DAB|RETRAIT\s+AU\s+DISTRIBUTEUR|RETRAIT|DAB)(\s+(DU\s+)?\d{1,2}[\/\-]\d{1,2}([\/\-]\d{2,4})?)?\s+/i,
    /^(COTIS(ATION)?(\s+MENSUELLE)?|COMMISSION|FRAIS\s+BANCAIRES?)\s+/i,
    /^(DU|DE|VERS|POUR)\s+/i,
  ];

  let changed = true;
  let iterations = 0;
  while (changed && iterations < 5) {
    changed = false;
    iterations++;
    for (const rx of prefixRegexes) {
      if (rx.test(name)) {
        name = name.replace(rx, "").trim();
        changed = true;
      }
    }
  }

  name = name.replace(/(?:^|\s+)\d{1,2}[Hh:]\d{2}(?:[:\.]\d{2})?(?:\s+|$)/g, " ");
  name = name.replace(/(?:^|\s+)\d{1,2}[\/\-\.]\d{1,2}(?:[\/\-\.]\d{2,4})?(?:\s+|$)/g, " ");
  name = name.replace(/\bCB\*\d+\b/gi, "");
  name = name.replace(/\bX\d{4}\b/gi, "");
  name = name.replace(/\s+(?=[A-Z0-9]*\d)[A-Z0-9]{8,}\s*$/g, "");
  name = name.replace(/\s+/g, " ").trim();

  const target = name || rawLabel.replace(/[\r\n\t]+/g, " ").trim();
  if (!target) return "Inconnu";

  return target
    .split(" ")
    .map((word) => {
      if (!word) return "";
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(" ");
}

/**
 * Table de correspondance native pour les exports Caisse d'Épargne (BPCE) :
 * Exploite les colonnes 'Categorie' et 'Sous categorie' de la banque pour mapper
 * directement vers les catégories officielles de Krona.
 */
export function mapCaisseEpargneCategory(
  category?: string,
  subCategory?: string
): { category: OfficialCategory; isSubscription?: boolean; isInternalTransfer?: boolean } | null {
  if (!category && !subCategory) return null;

  const cat = normalizeText(category || "");
  const sub = normalizeText(subCategory || "");

  // 1. ALIMENTATION & RESTAURATION
  if (cat.includes("alimentation") || cat.includes("nourriture") || cat.includes("repas")) {
    if (
      sub.includes("restau") ||
      sub.includes("fast food") ||
      sub.includes("fast-food") ||
      sub.includes("snack") ||
      sub.includes("bar") ||
      sub.includes("cafe") ||
      sub.includes("brasserie") ||
      sub.includes("bistrot")
    ) {
      return { category: CATEGORIES.restaurants.label as OfficialCategory, isSubscription: false };
    }
    return { category: CATEGORIES.courses.label as OfficialCategory, isSubscription: false };
  }

  if (
    cat.includes("restaurant") ||
    cat.includes("restauration") ||
    cat.includes("bar") ||
    cat.includes("cafe")
  ) {
    return { category: CATEGORIES.restaurants.label as OfficialCategory, isSubscription: false };
  }

  // 2. TRANSPORTS & VÉHICULE
  if (
    cat.includes("transport") ||
    cat.includes("vehicule") ||
    cat.includes("auto") ||
    cat.includes("moto") ||
    cat.includes("deplacement")
  ) {
    if (
      sub.includes("navigo") ||
      sub.includes("commun") ||
      sub.includes("abonnement") ||
      sub.includes("forfait")
    ) {
      return { category: CATEGORIES.transports.label as OfficialCategory, isSubscription: true };
    }
    return { category: CATEGORIES.transports.label as OfficialCategory, isSubscription: false };
  }

  // 3. LOGEMENT & CHARGES FIXES
  if (
    cat.includes("logement") ||
    cat.includes("maison") ||
    cat.includes("habitat") ||
    cat.includes("immobilier")
  ) {
    if (
      sub.includes("internet") ||
      sub.includes("telephon") ||
      sub.includes("mobile") ||
      sub.includes("box") ||
      sub.includes("communication")
    ) {
      return { category: CATEGORIES.abonnements.label as OfficialCategory, isSubscription: true };
    }
    return { category: CATEGORIES.logement.label as OfficialCategory, isSubscription: false };
  }

  // 4. ABONNEMENTS & TÉLÉCOMMUNICATIONS / STREAMING
  if (
    cat.includes("abonnement") ||
    cat.includes("telecommunication") ||
    cat.includes("telephon") ||
    cat.includes("internet") ||
    cat.includes("multimedia") ||
    cat.includes("streaming")
  ) {
    return { category: CATEGORIES.abonnements.label as OfficialCategory, isSubscription: true };
  }

  // 5. LOISIRS, SORTIES & CULTURE
  if (
    cat.includes("loisir") ||
    cat.includes("sortie") ||
    cat.includes("spectacle") ||
    cat.includes("culture") ||
    cat.includes("voyage") ||
    cat.includes("vacance")
  ) {
    if (
      sub.includes("streaming") ||
      sub.includes("musique") ||
      sub.includes("video") ||
      sub.includes("presse") ||
      sub.includes("abonnement")
    ) {
      return { category: CATEGORIES.abonnements.label as OfficialCategory, isSubscription: true };
    }
    return { category: CATEGORIES.loisirs.label as OfficialCategory, isSubscription: false };
  }

  // 6. SHOPPING & MODE
  if (
    cat.includes("shopping") ||
    cat.includes("achat") ||
    cat.includes("mode") ||
    cat.includes("vetement") ||
    cat.includes("habillement") ||
    cat.includes("chaussure") ||
    cat.includes("beaute")
  ) {
    return { category: CATEGORIES.shopping.label as OfficialCategory, isSubscription: false };
  }

  // 7. SANTÉ
  if (
    cat.includes("sante") ||
    cat.includes("soin") ||
    cat.includes("medical") ||
    cat.includes("pharmacie") ||
    cat.includes("mutuelle")
  ) {
    return { category: CATEGORIES.sante.label as OfficialCategory, isSubscription: false };
  }

  // 8. REVENUS
  if (
    cat.includes("revenu") ||
    cat.includes("salaire") ||
    cat.includes("remuneration") ||
    cat.includes("aide") ||
    cat.includes("allocation") ||
    cat.includes("pension")
  ) {
    return { category: CATEGORIES.revenus.label as OfficialCategory, isSubscription: false };
  }

  // 9. VIREMENTS & ÉPARGNE
  if (
    cat.includes("virement") ||
    cat.includes("epargne") ||
    cat.includes("placement") ||
    cat.includes("mouvement")
  ) {
    if (
      sub.includes("interne") ||
      sub.includes("compte a compte") ||
      sub.includes("epargne") ||
      sub.includes("livret")
    ) {
      return {
        category: CATEGORIES.autre.label as OfficialCategory,
        isSubscription: false,
        isInternalTransfer: true,
      };
    }
    return { category: CATEGORIES.autre.label as OfficialCategory, isSubscription: false };
  }

  // 10. FRAIS BANCAIRES
  if (cat.includes("frais bancaire") || cat.includes("cotisation") || cat.includes("banque")) {
    return { category: CATEGORIES.frais_bancaires.label as OfficialCategory, isSubscription: false };
  }

  // 11. Analyse directe de la sous-catégorie
  if (sub.includes("hyper") || sub.includes("supermarche") || sub.includes("courses") || sub.includes("epicerie")) {
    return { category: CATEGORIES.courses.label as OfficialCategory, isSubscription: false };
  }
  if (sub.includes("restau") || sub.includes("fast food") || sub.includes("fast-food")) {
    return { category: CATEGORIES.restaurants.label as OfficialCategory, isSubscription: false };
  }
  if (sub.includes("peage") || sub.includes("stationnement") || sub.includes("carburant") || sub.includes("essence")) {
    return { category: CATEGORIES.transports.label as OfficialCategory, isSubscription: false };
  }
  if (sub.includes("internet") || sub.includes("telephonie") || sub.includes("mobile")) {
    return { category: CATEGORIES.abonnements.label as OfficialCategory, isSubscription: true };
  }
  if (sub.includes("pharmacie") || sub.includes("medecin") || sub.includes("dentiste")) {
    return { category: CATEGORIES.sante.label as OfficialCategory, isSubscription: false };
  }
  if (sub.includes("habillement") || sub.includes("chaussure") || sub.includes("pret a porter")) {
    return { category: CATEGORIES.shopping.label as OfficialCategory, isSubscription: false };
  }

  return null;
}

const GENERIC_RULE_WORDS = new Set([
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

const SPENDING_ONLY_KEYS = new Set<CategoryKey>(
  EXPENSE_CATEGORY_KEYS.filter((k) => k !== "autre")
);

function ruleMatchesDirectionAndContext(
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

/**
 * Table de correspondance déterministe sur le code MCC (ISO 18245) renvoyé par Enable Banking.
 */
export function mapMccToCategory(mcc?: string, amount?: number): CategorizationResult | null {
  const code = (mcc || "").replace(/\D/g, "").trim();
  if (!code) return null;

  if (["5411", "5422", "5441", "5451", "5462", "5499"].includes(code)) {
    return makeResult("courses");
  }
  if (["5811", "5812", "5813", "5814"].includes(code)) {
    return makeResult("restaurants");
  }
  if (["4111", "4112", "4121", "4131", "4511", "4784", "5541", "5542", "7523"].includes(code)) {
    return makeResult("transports");
  }
  if (["4812", "4814", "4899"].includes(code)) {
    return makeResult("abonnements", { isSubscription: true });
  }
  if (["5912", "8011", "8021", "8042", "8043", "8049", "8062", "8071", "8099"].includes(code)) {
    return makeResult("sante");
  }
  if (["4900", "6513"].includes(code)) {
    return makeResult("logement");
  }
  if (["6010", "6011"].includes(code) && typeof amount === "number" && amount < 0) {
    return makeResult("retraits");
  }
  if (["9311"].includes(code)) {
    return makeResult("impots");
  }
  if (["7832", "7922", "7929", "7991", "7996", "7998", "7999"].includes(code)) {
    return makeResult("loisirs");
  }
  if (
    typeof amount === "number" &&
    amount < 0 &&
    ["5311", "5611", "5621", "5631", "5641", "5651", "5661", "5681", "5691", "5699", "5732", "5942", "5977", "5993"].includes(code)
  ) {
    return makeResult("shopping");
  }
  return null;
}

/**
 * Dictionnaire complet de catégorisation locale par mots-clés (insensible à la casse et accents).
 */
export function categorizeLocally({
  label,
  rawLabel,
  amount,
  categoryBourso,
  bankCategory,
  subCategory,
  mcc,
  cache = {},
  ownerNames,
}: {
  label: string;
  rawLabel?: string;
  amount: number;
  categoryBourso?: string;
  bankCategory?: string;
  subCategory?: string;
  mcc?: string;
  cache?: LearningRuleMap;
  /** Réglage « Mes noms » : un virement à son propre nom est un virement interne. */
  ownerNames?: readonly string[];
}): CategorizationResult {
  const normLabel = normalizeText(label);
  const normRaw = normalizeText(rawLabel || "");
  const normCat = normalizeText(bankCategory || categoryBourso || "");
  const normSub = normalizeText(subCategory || "");
  const combined = `${normLabel} ${normRaw}`
    .replace(/[*_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  // 1. RÈGLE APPRISE UTILISATEUR (learningRules / cache local prioritaire, scopée par sens)
  const cachedRule = findLearnedRule(label, rawLabel, cache, amount);
  const ruleCat = cachedRule?.categorie || (cachedRule as { category?: string } | null)?.category;

  if (cachedRule && ruleCat) {
    const isRegul = isRegularisationCategory(ruleCat);
    const isInternal =
      isInternalTransferCategory(ruleCat) || isRegul || Boolean(cachedRule.isInternalTransfer);
    const resolvedKey: CategoryKey = isInternal ? "autre" : resolveCategoryKey(ruleCat);
    const resolvedLabel = getCategoryLabel(resolvedKey);
    const isSub =
      !isInternal &&
      (isSubscriptionCategory(resolvedLabel)
        ? cachedRule.isSubscription !== false
        : Boolean(cachedRule.isSubscription && resolvedKey === "transports"));

    return makeResult(resolvedKey, {
      isSubscription: isSub,
      isInternalTransfer: isInternal,
      excludeFromSpending: isInternal,
      excludeFromIncome: isInternal || isRegul,
    });
  }

  // 2. EXCLUSION BUDGÉTAIRE DES FLUX NEUTRES (Régularisations & Ajustements comptables)
  // Par libellé : uniquement un virement ou une régularisation du compte / du solde.
  // « AJUSTEMENT LOYER » ou « REGULARISATION FRAIS BANCAIRES » restent de vraies opérations.
  if (
    isNeutralRegularisationLabel(combined) ||
    normCat.includes("regularisation") ||
    normCat.includes("ajustement") ||
    normSub.includes("regularisation") ||
    normSub.includes("ajustement") ||
    /\b(regul|reguls)\b/.test(normCat) ||
    /\b(regul|reguls)\b/.test(normSub)
  ) {
    return makeResult("autre", {
      isInternalTransfer: true,
      excludeFromSpending: true,
      excludeFromIncome: true,
    });
  }

  // 2b. EXCLUSION BUDGÉTAIRE DES FLUX NEUTRES (Virements compte à compte & Mouvements internes)
  if (
    combined.includes("virement interne") ||
    combined.includes("transfert interne") ||
    combined.includes("virement depuis boursobank") ||
    combined.includes("virement vers boursobank") ||
    combined.includes("vir depuis boursobank") ||
    combined.includes("vir vers boursobank") ||
    /\b(virement|vir)\s+(vers|depuis)\s+(livret|ldds|pea|epargne|bourso|mon compte|compte)\b/.test(
      combined
    ) ||
    /\b(vir interne|vir compte)\b/.test(combined) ||
    combined.includes("comptes a comptes") ||
    combined.includes("compte a compte") ||
    combined.includes("mouvements internes") ||
    normCat.includes("mouvements internes") ||
    normCat.includes("comptes a comptes") ||
    normCat.includes("virement interne") ||
    normSub.includes("virement interne") ||
    normSub.includes("compte a compte")
  ) {
    return makeResult("autre", {
      isInternalTransfer: true,
      excludeFromSpending: true,
      excludeFromIncome: true,
    });
  }

  // 2c. EXCLUSION BUDGÉTAIRE DES FLUX D'ÉPARGNE (Livrets & Placements)
  if (
    amount > 0 &&
    (/\binter[eê]ts?\b/i.test(combined) ||
      /r[eé]mun[eé]ration\s+(livret|epargne)/i.test(combined)) &&
    !combined.includes("interet bancaire") &&
    !combined.includes("agios")
  ) {
    return makeResult("revenus", {
      excludeFromSpending: false,
      excludeFromIncome: false,
    });
  }

  if (
    combined.includes("livret") ||
    /\bldds\b/.test(combined) ||
    /\bpea\b/.test(combined) ||
    combined.includes("bourso+") ||
    (/\bepargne\b/.test(combined) &&
      !combined.includes("caisse d epargne") &&
      !combined.includes("caisse d'epargne")) ||
    matchesOwnerName(combined, ownerNames, amount) ||
    normCat.includes("epargne") ||
    normSub.includes("epargne") ||
    normSub.includes("livret")
  ) {
    return makeResult("autre", {
      isInternalTransfer: true,
      excludeFromSpending: true,
      excludeFromIncome: true,
    });
  }

  // RÈGLE SPÉCIFIQUE : Galeries Lafayette (Shopping vs Revenus selon le signe, hors avoirs/remboursements)
  if (
    combined.includes("galeries lafayette") ||
    combined.includes("galeries lafayet") ||
    combined.includes("societe anonyme des galeries la")
  ) {
    if (amount > 0 && !combined.includes("avoir") && !combined.includes("remboursement")) {
      return makeResult("revenus", { excludeFromSpending: false });
    }
    return makeResult("shopping", { excludeFromSpending: false });
  }

  // 3. MAPPING NATIF BANCAIRE (Caisse d'Épargne)
  const ceMapping = mapCaisseEpargneCategory(bankCategory || categoryBourso, subCategory);
  if (ceMapping) {
    const isInternal = Boolean(ceMapping.isInternalTransfer);
    const key = resolveCategoryKey(ceMapping.category);
    return makeResult(key, {
      isSubscription: amount < 0 && Boolean(ceMapping.isSubscription),
      isInternalTransfer: isInternal,
      excludeFromSpending: isInternal,
      excludeFromIncome: isInternal,
    });
  }

  // 4. MOTEUR HEURISTIQUE TEXTUEL

  // --- REVENUS ANNEXES & EXCEPTIONNELS (crédits uniquement) ---
  if (amount > 0) {
    const isRefundOrCredit = /\b(remboursement|rembt|avoir|annulation)\b/.test(combined);
    // Ventes d'occasion : revenu annexe (un remboursement d'achat Leboncoin reste un avoir Shopping).
    if (
      !isRefundOrCredit &&
      /\b(leboncoin|vinted|vestiaire collective|back market|backmarket|ebay|rakuten|selency)\b/.test(combined)
    ) {
      return makeResult("revenus_annexes");
    }
    // Remboursement d'impôts / trésor public.
    if (
      /\b(dgfip|impots?|tresor public|finances publiques|sip)\b/.test(combined) &&
      /\b(remboursement|rembt|restitution|degrevement|trop percu)\b/.test(combined)
    ) {
      return makeResult("revenus_exceptionnels");
    }
    // Prime ponctuelle (hors prime d'activité CAF et abonnements « Prime »), cadeau reçu.
    if (
      (/\bprimes?\b/.test(combined) &&
        !/\b(caf|activite|video|amazon|assurance)\b/.test(combined)) ||
      /\b(cadeau|etrennes)\b/.test(combined) ||
      normCat.includes("cadeau") ||
      /\bdons?\b/.test(normCat)
    ) {
      return makeResult("revenus_exceptionnels");
    }
  }

  // --- IMPÔTS & TAXES (débits ; un remboursement d'impôts est traité plus haut en revenu) ---
  if (
    amount < 0 &&
    (/\b(dgfip|impots?|tresor public|finances publiques|urssaf|antai|amendes?)\b/.test(combined) ||
      /\b(taxe fonciere|taxe d habitation|taxe habitation|prelevement a la source|impot sur le revenu)\b/.test(
        combined.replace(/'/g, " ")
      ))
  ) {
    return makeResult("impots");
  }

  // --- FRAIS BANCAIRES (débit, ou régularisation de frais en crédit qui réduit la catégorie) ---
  if (
    /\b(frais bancaires?|commissions? d ?intervention|agios|frais de tenue|tenue de compte|cotisation (carte|offre|forfait|compte|bancaire)|frais (de |sur )?(paiement|retrait|operation|change)s?( hors zone| a l etranger| etranger)?|frais hors zone|commission (sur|de) (change|paiement|retrait)|interets debiteurs)\b/.test(
      combined.replace(/'/g, " ")
    )
  ) {
    return makeResult("frais_bancaires");
  }

  // --- RETRAITS D'ESPÈCES ---
  if (amount < 0 && /\b(retrait|retraits|ret dab|dab|gab)\b/.test(combined)) {
    return makeResult("retraits");
  }

  // --- LOGEMENT & ÉNERGIE ---
  if (
    combined.includes("total direct energie") ||
    /\b(loyer|edf|engie|veolia|charges|assurance habitation|assurance)\b/.test(combined) ||
    combined.includes("eau de paris") ||
    combined.includes("suez")
  ) {
    return makeResult("logement");
  }

  // --- REVENUS & AIDES ---
  if (
    amount > 0 &&
    !combined.includes("remboursement") &&
    !combined.includes("avoir") &&
    !/\b(cpam|ameli|mutuelle|lydia|wero|paylib|leboncoin|vinted)\b/.test(combined) &&
    (
      combined.includes("pole emploi") ||
      combined.includes("france travail") ||
      /\b(salaire|paye|paie|caf|employeur|crous|bourse|allocation|apl|remuneration)\b/.test(combined) ||
      normCat.includes("salaire")
    )
  ) {
    return makeResult("revenus");
  }

  // --- SHOPPING (cas apple store avant apple) ---
  if (combined.includes("apple store")) {
    return makeResult("shopping");
  }

  // --- LOISIRS (cas fnac spectacles avant fnac) ---
  if (
    combined.includes("fnac spectacle") ||
    combined.includes("pathe") ||
    combined.includes("ugc") ||
    combined.includes("cinema") ||
    combined.includes("theatre") ||
    combined.includes("spectacle") ||
    combined.includes("billetterie") ||
    combined.includes("ticketmaster") ||
    combined.includes("shotgun") ||
    combined.includes("musee") ||
    combined.includes("centre de loisir") ||
    combined.includes("escape game") ||
    /\b(concert|festival|loisir|loisirs|bowling|laser)\b/.test(combined)
  ) {
    return makeResult("loisirs");
  }

  // --- COURSES ---
  if (
    combined.includes("boulangerie") ||
    combined.includes("marie blachere") ||
    combined.includes("e.leclerc") ||
    combined.includes("super u") ||
    combined.includes("u express") ||
    combined.includes("intermarche") ||
    combined.includes("biocoop") ||
    combined.includes("naturalia") ||
    combined.includes("monoprix") ||
    combined.includes("franprix") ||
    combined.includes("carrefour") ||
    combined.includes("auchan") ||
    combined.includes("picard") ||
    combined.includes("coccinelle") ||
    combined.includes("grand frais") ||
    combined.includes("lidl") ||
    combined.includes("aldi") ||
    /\b(leclerc|epicerie|hyper u)\b/.test(combined)
  ) {
    return makeResult("courses");
  }

  // --- RESTAURANTS & SORTIES ---
  if (
    combined.includes("uber eats") ||
    combined.includes("burger king") ||
    combined.includes("mcdonald") ||
    combined.includes("mc donald") ||
    combined.includes("mcdo") ||
    combined.includes("just eat") ||
    combined.includes("deliveroo") ||
    combined.includes("starbucks") ||
    combined.includes("columbus") ||
    combined.includes("dominos") ||
    combined.includes("subway") ||
    combined.includes("kfc") ||
    combined.includes("big mamma") ||
    combined.includes("pret a manger") ||
    combined.includes("goodnews") ||
    combined.includes("good news") ||
    combined.includes("vic co") ||
    combined.includes("vicco") ||
    combined.includes("elf food") ||
    combined.includes("supernature") ||
    combined.includes("ab copains") ||
    combined.includes("au chat qui") ||
    combined.includes("pacha club") ||
    combined.includes("pamela club") ||
    combined.includes("fluctuart") ||
    /\b(pizza|kebab|tacos|sushi|brasserie|bistrot|bistro|cafe|bar|crous|tasty|restaurant|resto|cantine|danu|liebe|kisoro|discotheque|boite de nuit|nightclub)\b/.test(
      combined
    )
  ) {
    return makeResult("restaurants");
  }

  // --- ABONNEMENTS (Télécoms & Internet) ---
  if (
    combined.includes("free mobile") ||
    combined.includes("free fibre") ||
    combined.includes("freebox") ||
    combined.includes("red by sfr") ||
    combined.includes("bouygues") ||
    combined.includes("sosh") ||
    /\bsfr\b/.test(combined) ||
    (/\borange\b/.test(combined) &&
      !/\b(jus|fruit|fleur|marmelade|confiture|hotel|cafe)\b/.test(combined)) ||
    (normLabel.includes("free") &&
      (normLabel.includes("telecom") || normLabel.includes("mobile") || normLabel.includes("box")))
  ) {
    return makeResult("abonnements", { isSubscription: amount < 0 });
  }

  // --- ABONNEMENTS (Sport) ---
  if (
    combined.includes("basic fit") ||
    combined.includes("basic-fit") ||
    combined.includes("fitness park") ||
    combined.includes("on air") ||
    combined.includes("keep cool")
  ) {
    return makeResult("abonnements", { isSubscription: amount < 0 });
  }

  // --- SANTÉ ---
  if (
    combined.includes("pharmacie") ||
    combined.includes("doctolib") ||
    combined.includes("laboratoire") ||
    combined.includes("dentiste") ||
    combined.includes("optique") ||
    combined.includes("opticien") ||
    combined.includes("optic 2000") ||
    combined.includes("livi") ||
    combined.includes("kry.fr") ||
    combined.includes("cpam") ||
    combined.includes("ameli") ||
    combined.includes("secu") ||
    /\b(medecin|mutuelle|clinique|hopital)\b/.test(combined)
  ) {
    return makeResult("sante");
  }

  // --- ABONNEMENTS (Streaming, Cloud & Médias) ---
  if (
    combined.includes("apple.com/bill") ||
    combined.includes("apple one") ||
    combined.includes("prime video") ||
    combined.includes("amazon prime") ||
    combined.includes("google play") ||
    combined.includes("netflix") ||
    combined.includes("spotify") ||
    combined.includes("youtube") ||
    combined.includes("disney") ||
    combined.includes("canal+") ||
    combined.includes("canal plus") ||
    combined.includes("deezer") ||
    combined.includes("icloud") ||
    combined.includes("uber one") ||
    (/\bapple\b/.test(combined) && !combined.includes("apple store"))
  ) {
    return makeResult("abonnements", { isSubscription: amount < 0 });
  }

  // --- SHOPPING ---
  if (
    combined.includes("leroy merlin") ||
    combined.includes("bricomarche") ||
    combined.includes("bricomarc") ||
    combined.includes("castorama") ||
    combined.includes("mr bricolage") ||
    combined.includes("h&m") ||
    combined.includes("uniqlo") ||
    combined.includes("zalando") ||
    combined.includes("primark") ||
    combined.includes("darty") ||
    combined.includes("ikea") ||
    combined.includes("zara") ||
    combined.includes("asos") ||
    combined.includes("fnac") ||
    combined.includes("action") ||
    combined.includes("bershka") ||
    combined.includes("decathlon") ||
    combined.includes("sephora") ||
    combined.includes("amazon") ||
    /\b(boulanger|normal|tabac)\b/.test(combined)
  ) {
    return makeResult("shopping");
  }

  // --- TRANSPORTS ---
  if (
    combined.includes("ile-de-france mobilites") ||
    combined.includes("vinci autoroutes") ||
    combined.includes("totalenergies") ||
    combined.includes("transpole") ||
    combined.includes("ilevia") ||
    combined.includes("sanef") ||
    combined.includes("aprr") ||
    combined.includes("sncf") ||
    combined.includes("ratp") ||
    combined.includes("idfm") ||
    combined.includes("navigo") ||
    combined.includes("imagine r") ||
    combined.includes("air france") ||
    combined.includes("bolt") ||
    combined.includes("esso") ||
    combined.includes("shell") ||
    combined.includes("peage") ||
    combined.includes("parking") ||
    combined.includes("total access") ||
    combined.includes("station total") ||
    combined.includes("relais total") ||
    combined.includes("total contact") ||
    (/\b(uber|bp|station|vinci)\b/.test(combined) &&
      !combined.includes("uber eats") &&
      !combined.includes("uber one"))
  ) {
    return makeResult("transports");
  }

  // --- VIREMENTS SORTANTS VERS DES PROCHES -> Proches (clé « remboursements ») ---
  if (isOutgoingPeerTransfer({ label, rawLabel, amount, ownerNames })) {
    return makeResult("remboursements", {
      isInternalTransfer: false,
      excludeFromSpending: false,
      excludeFromIncome: false,
    });
  }

  // --- CRÉDITS DE PROCHES & REMBOURSEMENTS NON QUALIFIÉS -> Autre (« À classer », neutre) ---
  if (
    combined.includes("lydia") ||
    combined.includes("paylib") ||
    combined.includes("vir inst") ||
    combined.includes("virement de ") ||
    combined.includes("remboursement") ||
    combined.includes("avoir")
  ) {
    return makeResult("autre");
  }

  // 5. MOTS-CLÉS NORMES BOURSOBANK
  if (normCat) {
    if (normCat.includes("restaurant") || normCat.includes("bar") || normCat.includes("discotheque")) {
      return makeResult("restaurants");
    }
    if (normCat.includes("loisir") || normCat.includes("cinema") || normCat.includes("spectacle")) {
      return makeResult("loisirs");
    }
    if (normCat.includes("alimentation")) {
      return makeResult("courses");
    }
    if (normCat.includes("vetement") || normCat.includes("mobilier") || normCat.includes("decoration")) {
      return makeResult("shopping");
    }
    if (normCat.includes("transport") || normCat.includes("taxi")) {
      return makeResult("transports");
    }
    if (normCat.includes("telephonie") || normCat.includes("club") || normCat.includes("association")) {
      return makeResult("abonnements", { isSubscription: amount < 0 });
    }
    if (normCat.includes("medecin") || normCat.includes("frais medicaux") || normCat.includes("sante")) {
      return makeResult("sante");
    }
    if (
      normCat.includes("virement emis") ||
      normCat.includes("virement recu") ||
      normCat.includes("don") ||
      normCat.includes("cadeau")
    ) {
      return makeResult("autre");
    }
    if (normCat.includes("allocation") || normCat.includes("salaire")) {
      return makeResult("revenus");
    }
    if (normCat.includes("loyer") || normCat.includes("habitation")) {
      return makeResult("logement");
    }
    if (normCat.includes("impot") || normCat.includes("taxe")) {
      return makeResult("impots");
    }
    if (normCat.includes("frais bancaire") || normCat.includes("agios")) {
      return makeResult("frais_bancaires");
    }
    if (normCat.includes("retrait")) {
      return makeResult("retraits");
    }
  }

  // 6. CODE CATÉGORIE COMMERÇANT ISO 18245 (MCC Enable Banking)
  const mccMatch = mapMccToCategory(mcc, amount);
  if (mccMatch) {
    return mccMatch;
  }

  // Fallback officiel unique : "Autre"
  return makeResult("autre");
}

function stripStoreNoiseForMatch(value: string): string {
  return value
    .replace(/[*_]+/g, " ")
    .replace(/\s+(?:(?:sc|mag|magasin|n[°o]|no\.?)\s*)?\d{1,5}\s*$/i, "")
    .replace(/\s+\d+$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function isGenericMerchantSlug(slug: string): boolean {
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

export { OFFICIAL_CATEGORIES };
