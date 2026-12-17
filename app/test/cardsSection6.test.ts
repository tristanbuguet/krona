import { test } from "node:test";
import assert from "node:assert/strict";
import { computeSpendingPace, cumulativeByDay, resolveSpendingCeiling } from "../src/lib/spendingPace";
import { buildBalanceTrajectory, projectEndOfMonth } from "../src/lib/endOfMonthProjection";
import { sanitizeAllocationTargets, splitContribution } from "../src/lib/allocationTargets";
import { interleaveNewsByAsset, type RawParsedNews } from "../src/lib/marketNews";

test("plafond : pourcentage des revenus ou montant fixe", () => {
  const base = { spendingCeilingMode: "percent" as const, spendingCeilingPercent: 60, spendingCeilingAmount: 1000 };
  assert.equal(resolveSpendingCeiling(base, 1652), 991.2);
  assert.equal(resolveSpendingCeiling(base, 0), null);
  assert.equal(resolveSpendingCeiling({ ...base, spendingCeilingMode: "fixed" }, 0), 1000);
});

test("rythme : en avance au-delà de 5 points, dépassé au-delà de 100 %", () => {
  assert.equal(computeSpendingPace(500, 1000, 16, 31)?.state, "under"); // 50 % vs 52 %
  assert.equal(computeSpendingPace(650, 1000, 16, 31)?.state, "ahead");
  assert.equal(computeSpendingPace(1200, 1000, 16, 31)?.state, "over");
  assert.equal(computeSpendingPace(500, null, 16, 31), null);
});

test("cumul jour par jour, avoir inclus", () => {
  assert.deepEqual(
    cumulativeByDay([{ day: 1, delta: 100 }, { day: 3, delta: 50 }, { day: 3, delta: -20 }], 4),
    [100, 100, 130, 130]
  );
});

test("projection fin de mois", () => {
  const p = projectEndOfMonth({
    balanceNow: 1000,
    expectedIncome: 0,
    remainingFixedCharges: 200,
    variableSpentToDate: 300,
    elapsedDays: 10,
    daysInMonth: 30,
  });
  assert.equal(p.variableDaily, 30);
  assert.equal(p.remainingDays, 20);
  assert.equal(p.projected, 1000 - 200 - 600);
});

test("trajectoire : reconstruite à rebours puis droite vers la projection", () => {
  const t = buildBalanceTrajectory(1000, [500, -100, -50], 3, 5, 800);
  assert.deepEqual(t.actual, [1150, 1050, 1000]);
  assert.deepEqual(t.projected, [1000, 900, 800]);
});

test("versement réparti vers les positions sous-pondérées, somme exacte", () => {
  const positions = [
    { id: "WPEA", value: 700 },
    { id: "PAEEM", value: 100 },
    { id: "GOLD", value: 200 },
  ];
  const split = splitContribution(positions, { WPEA: 60, PAEEM: 20, GOLD: 20 }, 100);
  assert.equal(split.reduce((s, x) => s + x.amount, 0), 100);
  assert.equal(split[0].id, "PAEEM");
  assert.ok(!split.some((x) => x.id === "WPEA"));
});

test("cibles : valeurs invalides retirées", () => {
  assert.deepEqual(sanitizeAllocationTargets({ A: 50, B: "x", C: -3, D: 150 }), { A: 50, D: 100 });
  assert.deepEqual(sanitizeAllocationTargets(null), {});
});

test("actualités : alternance entre les actifs, l'or ne prend pas tout", () => {
  const mk = (tag: string, i: number, ms: number): RawParsedNews => ({
    id: `${tag}${i}`,
    title: `${tag} article ${i}`,
    source: "s",
    publishedMs: ms,
    publishedAt: "",
    tickerTag: tag,
    accentColor: "#fff",
    url: `https://n/${tag}/${i}`,
  });
  const gold = [1, 2, 3, 4].map((i) => mk("GOLD", i, 100 - i));
  const world = [1, 2].map((i) => mk("WPEA", i, 10 - i));
  const result = interleaveNewsByAsset([gold, world], 4);
  assert.deepEqual(result.map((n) => n.tickerTag), ["GOLD", "WPEA", "GOLD", "WPEA"]);
});
