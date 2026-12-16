/** Normalisation des textes et nettoyage des libellés commerçants. */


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
