import { test } from "node:test";
import assert from "node:assert/strict";
import { formatReclassLabel, restoreEntries, restoreTransactions } from "../src/lib/operationUndo";
import type { Transaction } from "../src/lib/types";

test("annuler un reclassement : corrections d'avant remises, nouvelles retirées", () => {
  const current = { a: "restaurants", b: "restaurants", c: "courses" };
  const restored = restoreEntries(current, { a: "shopping", b: undefined });
  assert.deepEqual(restored, { a: "shopping", c: "courses" });
  assert.deepEqual(current, { a: "restaurants", b: "restaurants", c: "courses" });
});

test("annuler un reclassement : opérations bancaires d'avant remises à leur place", () => {
  const tx = (id: string, categoryKey: Transaction["categoryKey"]) =>
    ({ id, name: id, amount: -10, categoryKey, type: "", date: "2026-12-01", month: "2026-12" }) as Transaction;
  const current = [tx("a", "restaurants"), tx("b", "courses")];
  const restored = restoreTransactions(current, { a: tx("a", "autre") });
  assert.deepEqual(restored.map((t) => [t.id, t.categoryKey]), [["a", "autre"], ["b", "courses"]]);
});

test("libellé du reclassement", () => {
  assert.deepEqual(formatReclassLabel(1, "Restaurants"), {
    title: "Restaurants",
    detail: "1 opération classée",
  });
  assert.deepEqual(formatReclassLabel(12, "Restaurants"), {
    title: "Restaurants",
    detail: "12 opérations classées",
  });
});
