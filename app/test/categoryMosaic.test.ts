import { test } from "node:test";
import assert from "node:assert/strict";
import { groupMosaicCategories, mosaicDeltaPct, squarify } from "../src/lib/categoryMosaic";

const cats = (values: number[]) => values.map((spent, i) => ({ id: `c${i}`, spent }));

test("mosaïque : peu de catégories, toutes ont leur tuile", () => {
  const g = groupMosaicCategories(cats([500, 300, 200]));
  assert.deepEqual(g.tiles.map((t) => t.id), ["c0", "c1", "c2"]);
  assert.equal(g.others.length, 0);
});

test("mosaïque : au-delà de 6, les plus petites partent dans « autres »", () => {
  const g = groupMosaicCategories(cats([1004, 964, 843, 562, 280, 150, 120, 93]));
  assert.equal(g.tiles.length, 5);
  assert.deepEqual(g.others.map((t) => t.id), ["c5", "c6", "c7"]);
  assert.equal(g.othersSpent, 363);
});

test("mosaïque : une catégorie seule ne forme pas un groupe « autres »", () => {
  const g = groupMosaicCategories(cats([900, 80, 20]));
  assert.deepEqual(g.tiles.map((t) => t.id), ["c0", "c1", "c2"]);
  assert.equal(g.others.length, 0);
});

test("mosaïque : les catégories minuscules sont regroupées", () => {
  const g = groupMosaicCategories(cats([900, 500, 10, 8, 5]));
  assert.deepEqual(g.tiles.map((t) => t.id), ["c0", "c1"]);
  assert.equal(g.othersSpent, 23);
});

test("squarify : surfaces proportionnelles et rectangle entièrement couvert", () => {
  const items = [600, 300, 100].map((value, i) => ({ id: `r${i}`, value }));
  const rects = squarify(items, 400, 250);
  assert.equal(rects.length, 3);
  const total = 400 * 250;
  for (const r of rects) {
    const expected = (items.find((i) => i.id === r.id)!.value / 1000) * total;
    assert.ok(Math.abs(r.width * r.height - expected) < 1e-6);
    assert.ok(r.x >= -1e-9 && r.y >= -1e-9);
    assert.ok(r.x + r.width <= 400 + 1e-6 && r.y + r.height <= 250 + 1e-6);
  }
  const covered = rects.reduce((s, r) => s + r.width * r.height, 0);
  assert.ok(Math.abs(covered - total) < 1e-6);
});

test("squarify : valeurs nulles ou zone vide", () => {
  assert.deepEqual(squarify([], 100, 100), []);
  assert.deepEqual(squarify([{ id: "a", value: 10 }], 0, 100), []);
  assert.equal(squarify([{ id: "a", value: 0 }, { id: "b", value: 5 }], 100, 100).length, 1);
});

test("écart au mois précédent : seulement s'il est net", () => {
  assert.equal(mosaicDeltaPct(1004, 720), 39);
  assert.equal(mosaicDeltaPct(562, 590), null); // −5 %
  assert.equal(mosaicDeltaPct(60, 50), null); // +20 % mais 10 € seulement
  assert.equal(mosaicDeltaPct(400, 600), -33);
  assert.equal(mosaicDeltaPct(100, 0), null);
});
