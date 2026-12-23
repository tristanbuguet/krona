/**
 * Annulation d'un reclassement : l'envoi au serveur attend UNDO_WINDOW_MS. Annuler dans ce délai
 * remet l'état local d'avant (corrections et opérations bancaires) et rien n'est envoyé :
 * ni transactions modifiées ni règle apprise côté serveur.
 */
import type { Transaction } from "./types";

export const UNDO_WINDOW_MS = 5000;

/** Restaure les entrées sauvegardées ; `undefined` = l'entrée n'existait pas, on la retire. */
export function restoreEntries<T>(
  current: Readonly<Record<string, T>>,
  snapshot: Readonly<Record<string, T | undefined>>
): Record<string, T> {
  const next = { ...current };
  for (const [id, previous] of Object.entries(snapshot)) {
    if (previous === undefined) delete next[id];
    else next[id] = previous;
  }
  return next;
}

/** Remet les opérations sauvegardées à leur place, par identifiant. */
export function restoreTransactions(
  current: readonly Transaction[],
  snapshot: Readonly<Record<string, Transaction>>
): Transaction[] {
  return current.map((tx) => snapshot[tx.id] ?? tx);
}

/** Textes de la notification : la catégorie en titre, le nombre d'opérations dessous. */
export function formatReclassLabel(
  count: number,
  categoryLabel: string
): { title: string; detail: string } {
  return count > 1
    ? { title: categoryLabel, detail: `${count} opérations classées` }
    : { title: categoryLabel, detail: "1 opération classée" };
}
