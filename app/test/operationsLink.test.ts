import { test } from "node:test";
import assert from "node:assert/strict";
import { buildOperationsHref, parseOperationsParams } from "../src/lib/operationsLink";

test("lien sans paramètre : /operations", () => {
  assert.equal(buildOperationsHref(), "/operations");
  assert.equal(buildOperationsHref({ filter: "all", merchant: "  " }), "/operations");
});

test("filtres en français dans l'URL", () => {
  assert.equal(buildOperationsHref({ filter: "expenses" }), "/operations?filter=depenses");
  assert.equal(buildOperationsHref({ filter: "review" }), "/operations?filter=a-classer");
});

test("aller-retour catégorie, commerçant, opération", () => {
  const href = buildOperationsHref({ category: "courses", merchant: "Netflix & Co", op: "tx-1" });
  const parsed = parseOperationsParams(new URLSearchParams(href.split("?")[1]));
  assert.equal(parsed.category, "courses");
  assert.equal(parsed.merchant, "Netflix & Co");
  assert.equal(parsed.op, "tx-1");
  assert.equal(parsed.filter, null);
  assert.equal(parsed.hasAny, true);
});

test("valeurs inconnues ignorées", () => {
  const parsed = parseOperationsParams(new URLSearchParams("category=inconnue&filter=xyz"));
  assert.equal(parsed.category, null);
  assert.equal(parsed.filter, null);
  assert.equal(parsed.hasAny, false);
});
