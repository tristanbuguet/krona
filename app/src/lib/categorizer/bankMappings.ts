/** Correspondances natives : catégories Caisse d'Épargne et codes MCC. */
import { CATEGORIES, OfficialCategory } from "../categories";
import { CategorizationResult, makeResult } from "./result";
import { normalizeText } from "./text";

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
