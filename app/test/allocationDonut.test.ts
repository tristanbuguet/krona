import test from "node:test";
import assert from "node:assert";
import { buildAllocationRows, buildDonutArcs, describeArc } from "../src/lib/allocationTargets";

const POSITIONS = [
  { id: "cw8::pea", label: "CW8", value: 6000, color: "#4566FF" },
  { id: "paeem::pea", label: "PAEEM", value: 3000, color: "#4566ff" },
  { id: "aapl::cto", label: "AAPL", value: 1000 },
];

test("buildAllocationRows : parts réelles et cibles ramenées sur 100", () => {
  const rows = buildAllocationRows(POSITIONS, { "cw8::pea": 35, "paeem::pea": 10, "aapl::cto": 5 });
  assert.deepStrictEqual(
    rows.map((r) => [r.id, r.realPct, r.targetPct]),
    [
      ["cw8::pea", 60, 70],
      ["paeem::pea", 30, 20],
      ["aapl::cto", 10, 10],
    ]
  );
});

test("buildAllocationRows : sans cible, targetPct est null", () => {
  assert.ok(buildAllocationRows(POSITIONS, {}).every((r) => r.targetPct === null));
});

test("buildAllocationRows : deux positions de même couleur restent distinctes", () => {
  const colors = buildAllocationRows(POSITIONS, {}).map((r) => r.color);
  assert.strictEqual(colors[0], "#4566ff");
  assert.strictEqual(new Set(colors).size, colors.length);
});

test("buildDonutArcs : proportions, écarts et segments nuls", () => {
  const arcs = buildDonutArcs([1, 0, 1], 4);
  assert.strictEqual(arcs[1], null);
  const [a, , b] = arcs;
  assert.ok(a && b);
  assert.strictEqual(a.endAngle - a.startAngle, 176);
  assert.strictEqual(b.endAngle - b.startAngle, 176);
  assert.strictEqual(b.startAngle - a.endAngle, 4);
  assert.deepStrictEqual(buildDonutArcs([5]), [{ startAngle: 0, endAngle: 360 }]);
  assert.deepStrictEqual(buildDonutArcs([0, 0]), [null, null]);
});

test("describeArc : tour complet en deux demi-cercles, quart de cercle en un arc", () => {
  assert.strictEqual((describeArc(50, 50, 10, 0, 360).match(/A /g) ?? []).length, 2);
  assert.strictEqual(describeArc(50, 50, 10, 0, 90), "M 50 40 A 10 10 0 0 1 60 50");
});
