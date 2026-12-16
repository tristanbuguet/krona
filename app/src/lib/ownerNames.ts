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

/** Vrai si le texte contient un des noms du titulaire, sur mots entiers. */
export function matchesOwnerName(text: string, ownerNames?: readonly string[]): boolean {
  const variants = buildOwnerNameVariants(ownerNames);
  if (variants.length === 0) return false;
  const haystack = ` ${toWords(text)} `;
  return variants.some((variant) => haystack.includes(` ${variant} `));
}
