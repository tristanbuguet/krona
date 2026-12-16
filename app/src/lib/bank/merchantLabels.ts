/** Nettoyage des libellés commerçants Open Banking (terminaux, alias de marques). */
import { cleanMerchantName } from "../categorization";

/**
 * Préfixes d'agrégateurs / terminaux de paiement (SumUp, Square, Zettle, PayPal, Stripe…)
 * qui précèdent le vrai nom du commerçant : "SNP*MLG EVENTS" -> "MLG EVENTS", "SQ *CAFE" -> "CAFE".
 */
export const PAYMENT_PROCESSOR_PREFIX =
  /^(?:SNP|SQ|SP|SUMUP|SUM\s?UP|ZTL|IZ|IZETTLE|PP|PAYPAL|STRIPE|STR|MOLLIE|ADY|ADYEN|PAYPLUG|DRI|GOOGLE|APPLE\.COM\/BILL|HELLOASSO|WWW|TPE)\s*\*\s*/i;

/**
 * Supprime les scories techniques des terminaux et passerelles :
 * - "Ebay 0*04-15396-3" (référence de commande après un astérisque)
 * - "Bolt.eu/o/2611010" (domaine + chemin de reçu)
 * - "Snp*mlg Events" (préfixe d'agrégateur)
 * Idempotent : peut être appliquée plusieurs fois sans altérer un libellé déjà propre.
 */
export function stripTerminalNoise(raw: string): string {
  let s = (raw || "").trim();
  if (!s) return s;

  for (let i = 0; i < 2; i++) s = s.replace(PAYMENT_PROCESSOR_PREFIX, "").trim();

  // Chemins d'URL / reçus : "BOLT.EU/O/2611010" -> "BOLT.EU"
  s = s.replace(/(\.[a-z]{2,4})\/\S*/gi, "$1");
  // Domaines : "BOLT.EU" -> "BOLT", "NETFLIX.COM" -> "NETFLIX", "WWW.AMAZON.FR" -> "AMAZON"
  s = s.replace(/^WWW\./i, "");
  s = s.replace(/\.(?:com|eu|fr|net|org|io|co|uk|de|es|it|nl|be|app|me)\b\.?/gi, " ");
  // Référence après astérisque : "EBAY 0*04-15396-3", "AMAZON*2K3L49", "UBER *TRIP 8DJ2"
  s = s.replace(/\s*[A-Z0-9]*\*[A-Z0-9][A-Z0-9\-\/.]*$/i, "");
  s = s.replace(/\s*\*+\s*$/, "");
  // Références numériques à tirets / longues séries de chiffres en fin de libellé : "04-15396-3", "2611010"
  s = s.replace(/\s+[0-9][0-9\-\/.]{4,}$/g, "");
  s = s.replace(/\s+\d{5,}\b/g, " ");
  // Numéros de magasin, caisse, zone ou codes terminaux en fin de libellé (ex. "Franprix 5045" -> "Franprix", "Picard 2" -> "Picard")
  s = s.replace(/\s+(?:(?:SC|MAG|MAGASIN|N[°O]|NO\.?)\s*)?\d{1,5}\s*$/i, "").trim();
  // Séparateurs orphelins
  s = s.replace(/[*_#]+/g, " ").replace(/\s+-\s*$/, "").replace(/\s+/g, " ").trim();

  return s || (raw || "").trim();
}

/** Graphies officielles des marques dont le Title Case générique est incorrect. */
export const MERCHANT_ALIASES: Array<[RegExp, string]> = [
  [/^ebay\b.*$/i, "eBay"],
  [/^bolt\b(?!\s+food).*$/i, "Bolt"],
  [/^bolt\s+food\b.*$/i, "Bolt Food"],
  [/^paypal\b.*$/i, "PayPal"],
  [/^amazon\s*(prime|prime video)\b.*$/i, "Amazon Prime"],
  [/^(amazon|amzn)(\s*(mktp|mktplace|marketplace|eu|payments|digital|fr))*\b.*$/i, "Amazon"],
  [/^netflix\b.*$/i, "Netflix"],
  [/^spotify\b.*$/i, "Spotify"],
  [/^uber\s+eats\b.*$/i, "Uber Eats"],
  [/^uber\s+one\b.*$/i, "Uber One"],
  [/^uber(\s+trip|\s+bv|\s+help)?\b(?!\s+(eats|one)).*$/i, "Uber"],
  [/^deliveroo\b.*$/i, "Deliveroo"],
  [/^sncf\b.*$/i, "SNCF"],
  [/^ratp\b.*$/i, "RATP"],
  [/^(free\s+mobile|freemobile)\b.*$/i, "Free Mobile"],
  [/^sfr\b.*$/i, "SFR"],
  [/^edf\b.*$/i, "EDF"],
  [/^ikea\b.*$/i, "IKEA"],
  [/^lidl\b.*$/i, "Lidl"],
  [/^apple\b.*$/i, "Apple"],
  [/^google\b.*$/i, "Google"],
  [/^vinted\b.*$/i, "Vinted"],
  [/^lydia\b.*$/i, "Lydia"],
  [/^mlg\s+events?\b.*$/i, "MLG Events"],
  [/^basic\s*fit(\s+ii|\s+sc\s*\d+)?\b.*$/i, "Basic Fit"],
  [/^bouygues(\s+telecom)?(\s+sc\s*\d+)?\b.*$/i, "Bouygues Telecom"],
];

export function applyMerchantAlias(name: string): string {
  for (const [regex, canonical] of MERCHANT_ALIASES) {
    if (regex.test(name)) return canonical;
  }
  return name;
}

/**
 * Nettoie en profondeur les libellés Open Banking bruts :
 * - Supprime les préfixes techniques de carte (CARTE DD/MM/YY ... CB*XXXX)
 * - Normalise les caractères spéciaux parasites d'enseignes (UBER *EATS -> Uber Eats, SHOTGUN* -> Shotgun)
 * - Corrige les noms d'enseignes tronqués à 16 caractères (GALERIES LAFAYET -> Galeries Lafayette)
 * - Supprime les codes de caisse/département isolés en fin de libellé carte (ex. PICARD 2 -> Picard)
 */
export function cleanOpenBankingMerchantLabel(raw: string, isCardLabel: boolean = false): string {
  if (!raw) return "";
  let s = raw.replace(/[\r\n\t]+/g, " ").trim();

  const looksLikeCard =
    isCardLabel ||
    /^(CARTE|PAIEMENT\s+CB|PAIEMENT\s+CARTE|ACHAT\s+CB|CB\b)/i.test(s) ||
    /\bCB\*\d+/i.test(s);

  // Supprimer les codes cartes CB*XXXX avant de nettoyer les suffixes numériques
  s = s.replace(/\bCB\*\d+\b/gi, " ").trim();

  // Nettoyer les préfixes redondants "VIR Virement" -> "Virement"
  s = s.replace(/^VIR(EMENT)?\s+(?=VIREMENT\b)/i, "").trim();

  // Normaliser les séparateurs techniques d'enseignes
  s = s.replace(/\bUBER\s*\*\s*EATS(?:\s+HELP\.U\w*)?/gi, "Uber Eats");
  s = s.replace(/\bUBER\s*\*\s*ONE(?:\s+MEMBE\w*)?/gi, "Uber One");
  s = s.replace(/\bSHOTGUN\s*\*/gi, "Shotgun ");
  s = s.replace(/\bMC\s+DONALD\s*S\b/gi, "McDonald's");
  s = s.replace(/\bGALERIES\s+LAFAYET(?:TE)?\b/gi, "Galeries Lafayette");
  s = s.replace(/\bGOOD\s*NEWS(?:\s+LA\s+FAYE\w*)?/gi, "Goodnews");
  s = s.replace(/\bVIC\s+CO\b/gi, "Vicco");
  s = s.replace(/\bBOUYGUES\s+TELECOM\s+BOUYGUES\s+TELE\w*/gi, "Bouygues Telecom");
  s = s.replace(/\bSC\.?AUT\.?TASTY\s+CROU\w*/gi, "Tasty Crous");

  // Si c'est un libellé carte ou commerçant, retirer le numéro de magasin/caisse/zone final isolé
  if (looksLikeCard) {
    s = s.replace(/\s+(?:(?:SC|MAG|MAGASIN|N[°O]|NO\.?)\s*)?\d{1,5}\s*$/i, "").trim();
  }

  s = stripTerminalNoise(s);

  const cleaned = cleanMerchantName(s);
  return applyMerchantAlias(cleaned);
}
