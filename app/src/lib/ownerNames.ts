/**
 * Noms du titulaire des comptes (réglage « Mes noms »). Un virement portant l'un de ces noms
 * est un virement entre ses propres comptes : il est neutralisé, jamais compté en dépense
 * ni en revenu. Aucune donnée personnelle n'est écrite en dur dans les règles.
 */

function toWords(value: string): string {
  return (value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** « Prénom Nom » donne aussi « Nom Prénom », l'ordre varie selon les banques. */
export function buildOwnerNameVariants(ownerNames?: readonly string[]): string[] {
  if (!Array.isArray(ownerNames)) return [];
  const variants = new Set<string>();
  for (const raw of ownerNames) {
    const words = toWords(raw);
    // Un seul mot (prénom seul) est trop ambigu : il exclurait des virements de proches.
    if (!words || !words.includes(" ")) continue;
    variants.add(words);
    variants.add(words.split(" ").reverse().join(" "));
  }
  return Array.from(variants);
}

/** Préfixe des règles d'exclusion générées depuis « Mes noms » (voir matchesExclusionRules). */
export const OWNER_RULE_PREFIX = "owner:";

/**
 * Vrai si le texte contient un des noms du titulaire comme contrepartie, sur mots entiers.
 * Pour un débit (amount < 0), « Virement de <titulaire> » désigne l'émetteur, toujours le
 * titulaire : ce n'est pas un virement vers soi-même, on ignore cette mention.
 */
export function matchesOwnerName(
  text: string,
  ownerNames?: readonly string[],
  amount?: number
): boolean {
  const variants = buildOwnerNameVariants(ownerNames);
  if (variants.length === 0) return false;
  let haystack = ` ${toWords(text)} `;
  if (typeof amount === "number" && amount < 0) {
    for (const variant of variants) {
      haystack = haystack
        .split(` de ${variant} `).join(" ")
        .split(` depuis ${variant} `).join(" ")
        .split(` par ${variant} `).join(" ")
        .split(` from ${variant} `).join(" ");
    }
  }
  return variants.some((variant) => haystack.includes(` ${variant} `));
}
