import os from "node:os";
import path from "node:path";

/**
 * Emplacement du store local (utilisé quand Neon n'est pas configuré).
 * - `KRONA_DATA_DIR` s'il est défini ;
 * - sous `node --test` (variable NODE_TEST_CONTEXT posée par Node pour chaque fichier de test) :
 *   un dossier temporaire propre au processus, pour ne jamais toucher les vraies données ;
 * - sinon `.krona-cloud/` à la racine de l'app.
 * Résolu à chaque appel (jamais figé à l'import) pour que les tests puissent le rediriger.
 */
export function getLocalStoreDir(): string {
  const override = process.env.KRONA_DATA_DIR?.trim();
  if (override) return path.resolve(override);
  if (process.env.NODE_TEST_CONTEXT) {
    return path.join(os.tmpdir(), `krona-test-store-${process.pid}`);
  }
  return path.join(process.cwd(), ".krona-cloud");
}

export function getLocalStoreFile(): string {
  return path.join(getLocalStoreDir(), "users-cloud-store.json");
}
