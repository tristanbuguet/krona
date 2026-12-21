/**
 * Résultat d'une synchro bancaire réussie, affiché quelques secondes à la place du bouton
 * et dans la pastille : une synchro qui ramène 12 opérations ne doit pas ressembler à une
 * synchro qui n'en ramène aucune.
 */
export interface BankSyncResult {
  /** Opérations réellement nouvelles après déduplication. */
  addedCount: number;
  /** Horodatage de la fin de synchro : deux résultats identiques restent distincts. */
  at: number;
}

/** Durée d'affichage du résultat avant le retour à l'état normal. */
export const SYNC_RESULT_FLASH_MS = 2800;

/** Libellé complet : bouton du menu banque et annonce aux lecteurs d'écran. */
export function formatSyncResultLabel(addedCount: number): string {
  if (addedCount <= 0) return "Déjà à jour";
  return addedCount === 1 ? "1 nouvelle opération" : `${addedCount} nouvelles opérations`;
}

/** Libellé court pour la pastille de la barre du haut. */
export function formatSyncResultShort(addedCount: number): string {
  if (addedCount <= 0) return "à jour";
  return addedCount === 1 ? "1 nouvelle" : `${addedCount} nouvelles`;
}
