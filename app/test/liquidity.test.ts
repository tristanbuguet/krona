import test from "node:test";
import assert from "node:assert";
import { buildLiquidityDots, classifyEnvelope, computeLiquidityBreakdown } from "../src/lib/liquidity";

const TODAY = "2026-12-19";

test("PEA de moins de 5 ans : bloqué, avec la date de libération", () => {
  const result = classifyEnvelope("pea", "PEA BoursoBank", "2023-03-12", TODAY);
  assert.strictEqual(result.tier, "bloque");
  assert.match(result.note, /12 mars 2028/);
});

test("PEA de plus de 5 ans : mobilisable", () => {
  assert.strictEqual(classifyEnvelope("pea", "PEA", "2020-01-02", TODAY).tier, "mobilisable");
  assert.strictEqual(classifyEnvelope("pea", "PEA", "2021-12-19", TODAY).tier, "mobilisable");
});

test("PEA sans date d'ouverture : compté comme bloqué", () => {
  assert.strictEqual(classifyEnvelope("pea", "PEA", null, TODAY).tier, "bloque");
});

test("CTO, assurance vie et crypto : mobilisables ; PER : bloqué", () => {
  assert.strictEqual(classifyEnvelope("trade-republic", "Trade Republic", null, TODAY).tier, "mobilisable");
  assert.strictEqual(classifyEnvelope("assurance-vie", "Assurance Vie", null, TODAY).tier, "mobilisable");
  assert.strictEqual(classifyEnvelope("crypto", "Crypto", null, TODAY).tier, "mobilisable");
  assert.strictEqual(classifyEnvelope("per", "PER Linxea", null, TODAY).tier, "bloque");
  // « Pearl » ne doit pas être pris pour un PEA ni « Perso » pour un PER.
  assert.strictEqual(classifyEnvelope("autre", "Pearl Perso", null, TODAY).tier, "mobilisable");
});

test("computeLiquidityBreakdown : paliers, total et parts à 100 %", () => {
  const result = computeLiquidityBreakdown({
    bankLines: [
      { id: "cc", label: "Compte courant", amount: 2000, isSavings: false },
      { id: "la", label: "Livret A", amount: 8000, isSavings: true },
    ],
    envelopes: [
      { slug: "pea", label: "PEA BoursoBank", value: 6000 },
      { slug: "pea", label: "PEA BoursoBank", value: 4000 },
      { slug: "crypto", label: "Crypto", value: 5000 },
    ],
    peaOpenedAt: "2024-05-01",
    referenceDateIso: TODAY,
  });
  assert.strictEqual(result.total, 25000);
  assert.deepStrictEqual(
    result.tiers.map((t) => [t.tier, t.amount, t.sharePct]),
    [
      ["disponible", 10000, 40],
      ["mobilisable", 5000, 20],
      ["bloque", 10000, 40],
    ]
  );
  // Les positions d'une même enveloppe sont regroupées.
  assert.strictEqual(result.lines.filter((l) => l.id === "env:pea").length, 1);
});

test("computeLiquidityBreakdown : un découvert réduit le disponible sans fausser les parts", () => {
  const result = computeLiquidityBreakdown({
    bankLines: [{ id: "cc", label: "Compte courant", amount: -500, isSavings: false }],
    envelopes: [{ slug: "crypto", label: "Crypto", value: 1000 }],
    peaOpenedAt: null,
    referenceDateIso: TODAY,
  });
  assert.strictEqual(result.total, 500);
  assert.deepStrictEqual(result.tiers.map((t) => t.sharePct), [0, 100, 0]);
});

test("buildLiquidityDots : proportions, ordre gauche-droite et palier minuscule visible", () => {
  const grid = buildLiquidityDots(
    [
      { tier: "disponible", label: "Disponible", amount: 500, sharePct: 50 },
      { tier: "mobilisable", label: "Mobilisable", amount: 499, sharePct: 50 },
      { tier: "bloque", label: "Bloqué", amount: 1, sharePct: 0 },
    ],
    10,
    4
  );
  assert.strictEqual(grid.length, 10);
  const flat = grid.flat();
  assert.strictEqual(flat.length, 40);
  assert.strictEqual(flat[0], "disponible");
  assert.strictEqual(flat[39], "bloque");
  assert.strictEqual(flat.filter((t) => t === "bloque").length, 1);
  assert.ok(!flat.includes(null));
});
