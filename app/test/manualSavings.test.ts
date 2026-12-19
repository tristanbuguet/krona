import { test } from "node:test";
import assert from "node:assert/strict";
import {
  computeManualSavings,
  defaultSavingsKeywords,
  findSavingsMovements,
  sanitizeManualSavings,
  savingsBalanceAt,
  type ManualSavingsAccount,
} from "../src/lib/manualSavings";

const livret: ManualSavingsAccount = {
  id: "livret-a",
  name: "Livret A",
  balance: 5000,
  balanceDate: "2026-12-10",
  keywords: ["Livret A"],
};

const tx = (id: string, date: string, name: string, amount: number, accountId = "courant") => ({
  id,
  date,
  name,
  amount,
  accountId,
});

const transactions = [
  tx("t1", "2026-12-05", "VIR VERS LIVRET A", -200), // avant le solde saisi
  tx("t2", "2026-12-10", "VIR VERS LIVRET A", -100), // le jour du solde : déjà compris
  tx("t3", "2026-12-12", "Virement vers Livret A", -300),
  tx("t4", "2026-12-15", "VIR DEPUIS LIVRET A", 150),
  tx("t5", "2026-12-16", "Carrefour Market", -42),
  tx("t6", "2026-12-16", "VIR VERS LIVRET BOURSO+", -500),
  tx("t7", "2026-12-17", "INTERETS LIVRET A", 30),
  tx("t8", "2026-12-17", "VIR VERS LIVRET A", -80, "hash-livret-relie"),
];

test("livret : seuls les virements avec ce livret sont retenus", () => {
  const mv = findSavingsMovements(livret, transactions, new Set(["hash-livret-relie"]));
  assert.deepEqual(mv.map((m) => m.id), ["t1", "t2", "t3", "t4"]);
  assert.deepEqual(mv.map((m) => m.amount), [200, 100, 300, -150]);
});

test("livret : un versement le fait monter, un retrait le fait baisser", () => {
  const [snap] = computeManualSavings([livret], transactions, "2026-12-19", new Set(["hash-livret-relie"]));
  assert.equal(snap.balance, 5000 + 300 - 150);
  assert.deepEqual(snap.movementsSinceAnchor.map((m) => m.id), ["t3", "t4"]);
});

test("livret : solde à une date passée, avant le solde saisi", () => {
  const mv = findSavingsMovements(livret, transactions);
  // Au 4 décembre : les versements du 5 et du 10 n'avaient pas encore eu lieu.
  assert.equal(savingsBalanceAt(livret, mv, "2026-12-04"), 5000 - 200 - 100);
  assert.equal(savingsBalanceAt(livret, mv, "2026-12-10"), 5000);
  assert.equal(savingsBalanceAt(livret, mv, "2026-12-13"), 5300);
});

test("livret : sans mot-clé, aucun mouvement", () => {
  assert.deepEqual(findSavingsMovements({ ...livret, keywords: [] }, transactions), []);
});

test("livret : validation des paramètres", () => {
  const out = sanitizeManualSavings([
    { id: "a", name: " Livret A ", balance: 1234.567, balanceDate: "2026-12-01" },
    { id: "b", name: "LDDS", balance: 10, balanceDate: "12/01/2026" },
    { id: "c", name: "", balance: 10, balanceDate: "2026-12-01" },
    "n'importe quoi",
  ]);
  assert.equal(out.length, 1);
  assert.deepEqual(out[0], { id: "a", name: "Livret A", balance: 1234.57, balanceDate: "2026-12-01", keywords: ["Livret A"] });
  assert.deepEqual(sanitizeManualSavings(undefined), []);
});

test("Livret Bourso+ : vrais libellés BoursoBank dans les deux sens", () => {
  const bourso: ManualSavingsAccount = {
    id: "bourso-plus",
    name: "Livret Bourso+",
    balance: 1000,
    balanceDate: "2026-12-01",
    keywords: defaultSavingsKeywords("Livret Bourso+"),
  };
  const ops = [
    tx("b1", "2026-12-02", "Vir Virement Depuis Boursobank Buguet", -800),
    tx("b2", "2026-12-02", "Vir Virement Depuis Boursobank Buguet", -10),
    tx("b3", "2026-12-18", "Virement depuis Livret Bourso+", 250),
    tx("b4", "2026-12-18", "Vir Inst Tristan Buguet", -200), // vers une autre banque : pas le livret
    tx("b5", "2026-12-18", "Virement depuis Livret Bourso+", 100),
  ];
  const [snap] = computeManualSavings([bourso], ops, "2026-12-19");
  assert.deepEqual(snap.movementsSinceAnchor.map((m) => m.id), ["b1", "b2", "b3", "b5"]);
  assert.equal(snap.balance, 1000 + 800 + 10 - 250 - 100);
  assert.deepEqual(defaultSavingsKeywords("Livret A"), ["Livret A"]);
});
