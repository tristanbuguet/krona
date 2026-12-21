import { test } from "node:test";
import assert from "node:assert/strict";
import { formatSyncResultLabel, formatSyncResultShort } from "../src/lib/bank/syncResult";

test("résultat de synchro : libellé selon le nombre d'opérations nouvelles", () => {
  assert.equal(formatSyncResultLabel(0), "Déjà à jour");
  assert.equal(formatSyncResultLabel(1), "1 nouvelle opération");
  assert.equal(formatSyncResultLabel(12), "12 nouvelles opérations");
  assert.equal(formatSyncResultShort(0), "à jour");
  assert.equal(formatSyncResultShort(1), "1 nouvelle");
  assert.equal(formatSyncResultShort(12), "12 nouvelles");
});
