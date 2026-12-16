import { matchesOwnerName } from "./ownerNames";
import { CategoryKey, OFFICIAL_CATEGORIES, OfficialCategory, getCategoryLabel, resolveCategoryKey } from "./categories";
import { isSubscriptionCategory, isInternalTransferCategory, isNeutralRegularisationLabel, isRegularisationCategory, LearningRuleMap } from "./types";
import { CategorizationResult, makeResult } from "./categorizer/result";
import { isOutgoingPeerTransfer } from "./categorizer/peerTransfers";
import { normalizeText } from "./categorizer/text";
import { mapCaisseEpargneCategory, mapMccToCategory } from "./categorizer/bankMappings";
import { findLearnedRule } from "./categorizer/learnedRules";
export * from "./categorizer/result";
export * from "./categorizer/peerTransfers";
export * from "./categorizer/text";
export * from "./categorizer/bankMappings";
export * from "./categorizer/learnedRules";

export type { OfficialCategory };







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


export { OFFICIAL_CATEGORIES };
