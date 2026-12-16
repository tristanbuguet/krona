import test from "node:test";
import assert from "node:assert/strict";
import { computeMonthSummary, toOperationItems } from "../src/lib/financialEngine";
import { categorizeLocally } from "../src/lib/categorization";
import { DEFAULT_SETTINGS, type KronaSettings } from "../src/lib/settings";
import { CATEGORIES, isIncomeCategory, resolveCategoryKey, type CategoryKey } from "../src/lib/categories";
import { findRefundSuggestion } from "../src/lib/refundMatching";
import { isSalaryTransaction, type Transaction } from "../src/lib/types";

const SETTINGS: KronaSettings = { ...DEFAULT_SETTINGS, fixedCharges: [] };
const RULES = DEFAULT_SETTINGS.exclusionRules;

function tx(id: string, name: string, amount: number, categoryKey: CategoryKey, date = "2026-11-10"): Transaction {
  return { id, name, amount, categoryKey, type: CATEGORIES[categoryKey].label, date, month: date.slice(0, 7) };
}

test("P1 : taxonomie — revenus annexes / exceptionnels et catégorie « Proches »", () => {
  assert.equal(isIncomeCategory("revenus"), true);
  assert.equal(isIncomeCategory("revenus_annexes"), true);
  assert.equal(isIncomeCategory("revenus_exceptionnels"), true);
  assert.equal(isIncomeCategory("remboursements"), false);
  assert.equal(CATEGORIES.remboursements.label, "Proches");
  // Rétrocompatibilité : anciens libellés stockés.
  assert.equal(resolveCategoryKey("Remboursements"), "remboursements");
  assert.equal(resolveCategoryKey("Virements proches & Remboursements"), "remboursements");
  assert.equal(resolveCategoryKey("Proches"), "remboursements");
  assert.equal(resolveCategoryKey("Revenus annexes"), "revenus_annexes");
  assert.equal(resolveCategoryKey("Revenus exceptionnels"), "revenus_exceptionnels");
});

test("P1 : ventes d'occasion en revenus annexes, impôts / primes / cadeaux en exceptionnels", () => {
  const cases: Array<[string, number, CategoryKey]> = [
    ["VIR LEBONCOIN VENTE", 600, "revenus_annexes"],
    ["VINTED PAIEMENT", 45, "revenus_annexes"],
    ["REMBOURSEMENT LEBONCOIN", 30, "autre"], // jamais un revenu annexe : reste « À classer »
    ["VIR SEPA DGFIP REMBOURSEMENT IMPOT", 640, "revenus_exceptionnels"],
    ["PRIME TRIMESTRIELLE", 900, "revenus_exceptionnels"],
    ["CADEAU ANNIVERSAIRE MAMIE", 50, "revenus_exceptionnels"],
    ["PRIME D ACTIVITE CAF", 180, "revenus"],
    ["VIR SEPA ACME SAS SALAIRE NOVEMBRE", 2100, "revenus"],
    ["VIR INST LYDIA DE MARC DUPONT", 22, "autre"],
    ["FREE FIBRE", -29.99, "abonnements"],
    ["PRET A MANGER", -11, "restaurants"],
    ["OPTICIEN LISSAC", -238, "sante"],
  ];
  for (const [label, amount, expected] of cases) {
    assert.equal(categorizeLocally({ label, amount }).categoryKey, expected, label);
  }
});

test("P1 : revenus annexes et exceptionnels comptent en revenus mais jamais comme salaire", () => {
  const s = computeMonthSummary(
    [
      tx("1", "Salaire", 2000, "revenus"),
      tx("2", "Vinted", 45, "revenus_annexes"),
      tx("3", "DGFIP remboursement", 640, "revenus_exceptionnels"),
      tx("4", "Carrefour", -100, "courses"),
    ],
    "2026-11",
    SETTINGS,
    "2026-12",
    "2026-12-16"
  );
  assert.equal(s.revenus, 2685);
  assert.equal(s.depenses, 100);
  assert.equal(isSalaryTransaction(tx("p", "PRIME SALAIRE", 900, "revenus_exceptionnels"), 0, RULES), false);
  assert.equal(isSalaryTransaction(tx("v", "VIR VINTED", 600, "revenus_annexes"), 0, RULES), false);
});

test("P1 : un remboursement de proche dans « Proches » compense l'avance envoyée", () => {
  const s = computeMonthSummary(
    [tx("1", "VIR INST MARC DUPONT", -40, "remboursements"), tx("2", "Lydia Marc Dupont", 40, "remboursements")],
    "2026-11",
    SETTINGS,
    "2026-12",
    "2026-12-16"
  );
  assert.equal(s.depenses, 0);
  assert.equal(s.revenus, 0);
});

test("P1 : suggestion — avance envoyée à la même personne", () => {
  const credit = tx("c", "VIR INST LYDIA DE MARC DUPONT", 40, "autre", "2026-11-12");
  const all = [
    tx("a", "VIR INST MARC DUPONT", -40, "remboursements", "2026-11-05"),
    tx("r", "Big Mamma", -80, "restaurants", "2026-11-11"),
    credit,
  ];
  const s = findRefundSuggestion(credit, all);
  assert.equal(s?.transactionId, "a");
  assert.equal(s?.reason, "avance");
  assert.equal(s?.categoryKey, "remboursements");
});

test("P1 : suggestion — part exacte d'une dépense partagée", () => {
  const credit = tx("c", "WERO JULIE MARTIN", 27, "autre", "2026-11-12");
  const all = [
    tx("r1", "Sushi Shop", -35, "restaurants", "2026-11-11"),
    tx("r2", "Big Mamma", -81, "restaurants", "2026-11-08"),
    credit,
  ];
  const s = findRefundSuggestion(credit, all);
  assert.equal(s?.transactionId, "r2");
  assert.equal(s?.reason, "partage");
  assert.equal(s?.categoryKey, "restaurants");
});

test("P1 : suggestion — aucune dépense plausible, pas de proposition", () => {
  const credit = tx("c", "VIR INST DE MARC DUPONT", 300, "autre", "2026-11-12");
  const all = [tx("r", "Boulangerie", -4, "courses", "2026-11-11"), credit];
  assert.equal(findRefundSuggestion(credit, all), null);
  // Une dépense de plus de 30 jours n'est jamais proposée.
  const old = [tx("r", "Big Mamma", -600, "restaurants", "2026-09-01"), credit];
  assert.equal(findRefundSuggestion(credit, old), null);
});

test("P1 : les opérations exposent l'état « À classer » et la suggestion", () => {
  const all = [
    tx("r", "Big Mamma", -80, "restaurants", "2026-11-08"),
    tx("c", "VIR INST LYDIA DE JULIE MARTIN", 40, "autre", "2026-11-12"),
    tx("s", "VIR SEPA ACME SAS", 2100, "autre", "2026-11-01"),
    tx("z", "Avoir Zara", 20, "shopping", "2026-11-03"),
  ];
  const ops = toOperationItems(all, "2026-11", RULES, "2026-11-16");
  const byId = new Map(ops.map((o) => [o.id, o]));
  assert.equal(byId.get("c")?.needsReview, true);
  assert.equal(byId.get("c")?.refundSuggestion?.transactionId, "r");
  assert.equal(byId.get("s")?.needsReview, true);
  assert.equal(byId.get("s")?.refundSuggestion, undefined);
  assert.equal(byId.get("z")?.needsReview, false);
  assert.equal(byId.get("r")?.needsReview, false);
});
