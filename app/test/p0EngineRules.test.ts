import test from "node:test";
import assert from "node:assert/strict";
import { computeMonthSummary } from "../src/lib/financialEngine";
import { categorizeLocally } from "../src/lib/categorization";
import { DEFAULT_SETTINGS, type KronaSettings } from "../src/lib/settings";
import {
  isInternalTransferTransaction,
  isSalaryTransaction,
  matchesExclusionRules,
  type Transaction,
} from "../src/lib/types";
import type { CategoryKey } from "../src/lib/categories";

const SETTINGS: KronaSettings = { ...DEFAULT_SETTINGS, fixedCharges: [] };
const RULES = DEFAULT_SETTINGS.exclusionRules;

function tx(id: string, name: string, amount: number, categoryKey: CategoryKey): Transaction {
  return { id, name, amount, categoryKey, type: categoryKey, date: "2026-11-10", month: "2026-11" };
}

function summary(txs: Transaction[]) {
  return computeMonthSummary(txs, "2026-11", SETTINGS, "2026-12", "2026-12-16");
}

test("P0-1 : un crédit « Autre » non qualifié est neutre (ne réduit pas les dépenses)", () => {
  const s = summary([
    tx("1", "Carrefour", -400, "courses"),
    tx("2", "Resto", -300, "restaurants"),
    tx("3", "VIR SEPA ACME SAS", 2100, "autre"),
  ]);
  assert.equal(s.revenus, 0);
  assert.equal(s.depenses, 700);
  assert.equal(s.cashflowNet, -700);
});

test("P0-1 : le total des dépenses est toujours la somme des catégories", () => {
  // Remboursement santé supérieur à la dépense santé du mois : Santé tombe à 0 sans déborder.
  const s = summary([
    tx("1", "Pharmacie", -20, "sante"),
    tx("2", "CPAM", 50, "sante"),
    tx("3", "Carrefour", -100, "courses"),
  ]);
  const sumCategories = [...s.categoryTotals.values()].reduce((a, b) => a + b, 0);
  assert.equal(s.depenses, 100);
  assert.equal(sumCategories, s.depenses);
  assert.equal(s.categoryTotals.has("sante"), false);
});

test("P0-1 : un avoir dans une catégorie de dépense réduit toujours cette catégorie", () => {
  const s = summary([tx("1", "Zara", -120, "shopping"), tx("2", "Avoir Zara", 40, "shopping")]);
  assert.equal(s.categoryTotals.get("shopping"), 80);
  assert.equal(s.depenses, 80);
});

test("P0-2 : les règles d'exclusion portent sur des mots entiers", () => {
  for (const name of ["CB PEARL STREET BAR", "PEARSON EDUCATION", "CB SPEARMINT CAFE"]) {
    assert.equal(matchesExclusionRules({ name }, RULES), false, name);
  }
  assert.equal(matchesExclusionRules({ name: "VIR SEPA VERS PEA BOURSOBANK" }, RULES), true);
  assert.equal(matchesExclusionRules({ name: "VIR INST TRADE REPUBLIC" }, RULES), true);
  assert.equal(matchesExclusionRules({ name: "VIREMENT VERS LIVRET A" }, RULES), true);
});

test("P0-2 : un paiement par carte n'est jamais exclu par une règle d'exclusion", () => {
  assert.equal(matchesExclusionRules({ name: "TRADE REPUBLIC CARD MONOPRIX" }, RULES), false);
  assert.equal(matchesExclusionRules({ name: "Monoprix", rawLabel: "CB TRADE REPUBLIC MONOPRIX" }, RULES), false);
  const s = summary([tx("1", "CB PEARL STREET BAR", -80, "restaurants")]);
  assert.equal(s.depenses, 80);
});

test("P0-3 : les intérêts de livret sont comptés en revenus, pas en salaire", () => {
  for (const name of ["INTERETS LIVRET A", "REMUNERATION LIVRET BOURSO+"]) {
    const cat = categorizeLocally({ label: name, amount: 12 });
    assert.equal(cat.categoryKey, "revenus", name);
    const t = { ...tx("i", name, 12, "revenus"), type: "Revenus" };
    assert.equal(isInternalTransferTransaction(t, RULES), false, name);
    assert.equal(isSalaryTransaction(t, 0, RULES), false, name);
  }
  const s = summary([tx("1", "INTERETS LIVRET A", 12.4, "revenus")]);
  assert.equal(s.revenus, 12.4);
  // Un virement depuis le livret reste un mouvement interne.
  assert.equal(isInternalTransferTransaction({ name: "VIR VIREMENT DEPUIS LIVRET BOURSO+", amount: 450 }, RULES), true);
});

test("P0-4 : « regul » et « ajustement » n'excluent que les virements de régularisation", () => {
  const ajustLoyer = categorizeLocally({ label: "AJUSTEMENT LOYER", amount: -120 });
  assert.equal(ajustLoyer.isInternalTransfer, false);
  assert.equal(isInternalTransferTransaction({ name: "AJUSTEMENT LOYER", amount: -120 }, RULES), false);
  assert.equal(isInternalTransferTransaction({ name: "CARREFOUR AJUSTEMENT CAISSE", amount: -45 }, RULES), false);
  assert.equal(isInternalTransferTransaction({ name: "REGULARISATION FRAIS BANCAIRES", amount: 8 }, RULES), false);

  const virRegul = categorizeLocally({ label: "Vir Regularisation Du Compte Boursobank", amount: 100 });
  assert.equal(virRegul.isInternalTransfer, true);
  assert.equal(isInternalTransferTransaction({ name: "VIR REGUL COMPTE", amount: 100 }, RULES), true);
});
