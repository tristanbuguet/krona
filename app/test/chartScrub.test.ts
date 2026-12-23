import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildDemoIntraday,
  buildPositionSeries,
  findHoldingStart,
  nearestIndex,
  resampleByX,
} from "../src/lib/chartScrub";

test("curseur : point le plus proche, bornes comprises", () => {
  const xs = [0, 10, 20, 30];
  assert.equal(nearestIndex(xs, -5), 0);
  assert.equal(nearestIndex(xs, 4), 0);
  assert.equal(nearestIndex(xs, 6), 1);
  assert.equal(nearestIndex(xs, 25), 2);
  assert.equal(nearestIndex(xs, 99), 3);
  assert.equal(nearestIndex([], 3), -1);
});

test("rééchantillonnage : nombre de points fixe, extrémités conservées", () => {
  const pts = [
    { x: 0, y: 0 },
    { x: 10, y: 10 },
    { x: 40, y: 10 },
  ];
  const out = resampleByX(pts, 5);
  assert.equal(out.length, 5);
  assert.deepEqual(out[0], { x: 0, y: 0 });
  assert.deepEqual(out[4], { x: 40, y: 10 });
  assert.equal(out[1].x, 10);
  assert.equal(out[1].y, 10);
  assert.equal(resampleByX([{ x: 3, y: 4 }], 3).length, 3);
});

test("série d'une position : ramenée à la valeur, séance complète en 1 jour", () => {
  const closes = [
    { timestamp: 1_000, closeEur: 100 },
    { timestamp: 2_000, closeEur: 110 },
  ];
  const series = buildPositionSeries(closes, 220, "1d", {
    now: 2_000,
    session: { start: 500, end: 5_000 },
    previousClose: 105,
  });
  assert.ok(series);
  assert.deepEqual(series.points.map((p) => p.value), [200, 220]);
  assert.deepEqual(series.domain, [500, 5_000]);
  assert.equal(series.baseline, 210);

  // Sans séance connue : de la première à la dernière cotation, référence au début.
  const plain = buildPositionSeries(closes, 220, "1d", { now: 2_000 });
  assert.deepEqual(plain?.domain, [1_000, 2_000]);
  assert.equal(plain?.baseline, 200);
});

test("série d'une position : fenêtre 1 mois et données insuffisantes", () => {
  const day = 86_400_000;
  const now = 400 * day;
  const closes = [
    { timestamp: now - 60 * day, closeEur: 50 },
    { timestamp: now - 20 * day, closeEur: 80 },
    { timestamp: now - 1 * day, closeEur: 100 },
  ];
  const month = buildPositionSeries(closes, 100, "1m", { now });
  assert.equal(month?.points.length, 2);
  assert.equal(month?.baseline, 80);
  assert.equal(buildPositionSeries(closes.slice(0, 1), 100, "1y", { now }), null);
});

test("démo : séance déterministe qui finit sur la valeur actuelle", () => {
  const a = buildDemoIntraday("pos-cw8", 13480, 1.2, new Date("2026-04-14T12:00:00Z"));
  const b = buildDemoIntraday("pos-cw8", 13480, 1.2, new Date("2026-04-14T12:00:00Z"));
  assert.deepEqual(a, b);
  assert.ok(Math.abs(a.closes[a.closes.length - 1].closeEur - 13480) < 0.01);
  assert.ok(a.session.end > a.closes[a.closes.length - 1].timestamp);
});

test("depuis l'achat : part du premier achat de la ligne détenue, référence au prix payé", () => {
  const order = (type: "buy" | "sell", date: string, quantity: number) => ({ type, date, quantity });
  const start = findHoldingStart([
    order("buy", "2026-03-10", 2),
    order("buy", "2025-01-05", 1),
    order("sell", "2025-06-01", 1),
  ]);
  assert.equal(start, Date.parse("2026-03-10T00:00:00Z"));
  assert.equal(findHoldingStart([order("buy", "2025-01-05", 1), order("sell", "2025-06-01", 1)]), null);

  const day = 86_400_000;
  const closes = [
    { timestamp: start! - day, closeEur: 50 },
    { timestamp: start! + day, closeEur: 80 },
    { timestamp: start! + 2 * day, closeEur: 100 },
  ];
  const series = buildPositionSeries(closes, 200, "buy", { since: start, costBasis: 190 });
  assert.deepEqual(series?.points.map((p) => p.value), [160, 200]);
  assert.equal(series?.baseline, 190);
});
