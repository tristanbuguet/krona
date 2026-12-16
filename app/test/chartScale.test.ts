import { test } from "node:test";
import assert from "node:assert/strict";
import { computeNiceScale, formatAxisEuroTicks } from "../src/lib/chartScale";

test("cashflow 1 652 € : axe à 2 000 €, pas à 3 000 €", () => {
  const s = computeNiceScale(0, 1652);
  assert.equal(s.max, 2000);
  assert.equal(s.min, 0);
});

test("mois négatifs : l'axe descend sous zéro", () => {
  const s = computeNiceScale(-785, 1652);
  assert.ok(s.min <= -785 && s.min > -1500, `min=${s.min}`);
  assert.ok(s.ticks.includes(0));
});

test("portefeuille 200-424 € sans zéro : axe serré", () => {
  const s = computeNiceScale(200, 424, { includeZero: false });
  assert.ok(s.max <= 500 && s.min >= 100, JSON.stringify(s));
});

test("libellés homogènes", () => {
  assert.deepEqual(formatAxisEuroTicks([0, 500, 1000, 1500, 2000]), ["0 €", "500 €", "1 000 €", "1 500 €", "2 000 €"].map((x) => x.replace(/ (\d)/, " $1")));
});

import { cutMonthToDay, previousMonthCutoffDay } from "../src/lib/engine/deltas";

test("comparaison à date : novembre coupé au 16 quand on est le 16 décembre", () => {
  const cutoff = previousMonthCutoffDay("2026-12", "2026-12", "2026-12-16");
  assert.equal(cutoff, 16);
  const items = [
    { date: "2026-11-10" },
    { date: "2026-11-25" },
    { date: "2026-12-02" },
  ];
  assert.deepEqual(cutMonthToDay(items, "2026-11", cutoff).map((i) => i.date), ["2026-11-10", "2026-12-02"]);
  assert.equal(previousMonthCutoffDay("2026-11", "2026-12", "2026-12-16"), null);
});
