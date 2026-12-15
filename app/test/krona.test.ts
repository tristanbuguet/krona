import test from "node:test";
import assert from "node:assert";
import { cleanMerchantName, categorizeLocally } from "../src/lib/categorization";
import {
  CATEGORIES,
  EXPENSE_CATEGORY_KEYS,
  OFFICIAL_CATEGORIES,
  resolveCategoryKey,
} from "../src/lib/categories";
import {
  Transaction,
  isSalaryTransaction,
  isAidTransaction,
  initialDemoTransactions,
  isInternalTransferCategory,
  isInternalTransferTransaction,
  isRegularisationCategory,
  isRegularisationTransaction,
} from "../src/lib/types";
import {
  mergeCloudAndLocalData,
  normalizeUserFinancialPayload,
  resolveUserAvatarUrl,
} from "../src/lib/cloudSync";

test("categorizeLocally applique la règle Shopping vs Revenus pour Galeries Lafayette", () => {
  const shopping = categorizeLocally({
    label: "Galeries Lafayette Paris",
    rawLabel: "PAIEMENT CB GALERIES LAFAYETTE",
    amount: -89.9,
    categoryBourso: "Autre",
  });
  assert.strictEqual(shopping.category, "Shopping");
  assert.strictEqual(shopping.categoryKey, "shopping");

  const income = categorizeLocally({
    label: "Galeries Lafayette",
    rawLabel: "VIR GALERIES LAFAYETTE SALAIRE",
    amount: 1450.0,
    categoryBourso: "Autre",
  });
  assert.strictEqual(income.category, "Revenus");
  assert.strictEqual(income.categoryKey, "revenus");
});

test("categorizeLocally classe les sorties culturelles et cinémas dans Loisirs", () => {
  const pathe = categorizeLocally({
    label: "Pathé Cinémas",
    rawLabel: "CB PATHE CINEMAS PARIS",
    amount: -34.0,
  });
  assert.strictEqual(pathe.category, "Loisirs");
  assert.strictEqual(pathe.categoryKey, "loisirs");

  const fnacSpectacles = categorizeLocally({
    label: "Fnac Spectacles",
    rawLabel: "CB FNAC SPECTACLES BILLETTERIE",
    amount: -62.0,
  });
  assert.strictEqual(fnacSpectacles.category, "Loisirs");
  assert.strictEqual(fnacSpectacles.categoryKey, "loisirs");
});

test("Registre unique des catégories : 9 dépenses (dont Loisirs et Autre) + 1 Revenus", () => {
  assert.strictEqual(EXPENSE_CATEGORY_KEYS.includes("loisirs"), true);
  assert.strictEqual(EXPENSE_CATEGORY_KEYS.includes("autre"), true);
  assert.strictEqual(OFFICIAL_CATEGORIES.includes("Loisirs"), true);
  assert.strictEqual(OFFICIAL_CATEGORIES.includes("Autre"), true);
  assert.strictEqual(OFFICIAL_CATEGORIES.includes("Revenus"), true);
  assert.strictEqual(CATEGORIES.loisirs.type, "expense");
  assert.strictEqual(CATEGORIES.revenus.type, "income");

  // Rétrocompatibilité des anciens libellés v1
  assert.strictEqual(resolveCategoryKey("Alimentation & Courses"), "courses");
  assert.strictEqual(resolveCategoryKey("Restos & Fast-Food"), "restaurants");
  assert.strictEqual(resolveCategoryKey("Sorties & Soirées"), "loisirs");
  assert.strictEqual(resolveCategoryKey("Shopping & Mode"), "shopping");
  assert.strictEqual(resolveCategoryKey("Abonnements & Forfaits"), "abonnements");
  assert.strictEqual(resolveCategoryKey("Santé & Soins"), "sante");
  assert.strictEqual(resolveCategoryKey("Logement & Maison"), "logement");
  assert.strictEqual(resolveCategoryKey("Revenus & Aides"), "revenus");
  assert.strictEqual(resolveCategoryKey("Virement interne"), "autre");
});

test("initialDemoTransactions reste vide par défaut pour le back-end", () => {
  assert.deepStrictEqual(initialDemoTransactions, []);
});

test("Détection des virements internes et régularisations vers exclusion stricte", () => {
  assert.strictEqual(isInternalTransferCategory("Virement interne"), true);
  assert.strictEqual(isInternalTransferCategory("Épargne & Trésorerie"), true);
  assert.strictEqual(isInternalTransferCategory("Courses"), false);
  assert.strictEqual(isRegularisationCategory("Régularisation"), true);
  assert.strictEqual(isRegularisationCategory("Ajustement de solde"), true);
  assert.strictEqual(isRegularisationCategory("Courses"), false);

  const creditRegul = categorizeLocally({
    label: "Regularisation De Compte",
    rawLabel: "REGULARISATION DE COMPTE 15/10",
    amount: 100,
  });
  assert.strictEqual(creditRegul.category, "Autre");
  assert.strictEqual(creditRegul.isInternalTransfer, true);
  assert.strictEqual(creditRegul.excludeFromSpending, true);
  assert.strictEqual(creditRegul.excludeFromIncome, true);

  const tx: Transaction = {
    id: "tx-int-1",
    name: "Virement vers Livret A",
    type: "Autre",
    amount: -300,
    date: "2026-04-03",
    month: "2026-04",
  };
  assert.strictEqual(isInternalTransferTransaction(tx), true);
  assert.strictEqual(isRegularisationTransaction({ name: "Regul compte" }), true);
  assert.strictEqual(isSalaryTransaction({ name: "Salaire Octobre", amount: 3000, type: "Revenus" }), true);
  assert.strictEqual(isAidTransaction({ name: "CAF APL", amount: 250, type: "Revenus" }), true);
});

test("cleanMerchantName supprime les préfixes carte/virement et met en forme", () => {
  assert.strictEqual(cleanMerchantName("PAIEMENT CB 14/04 CARREFOUR MARKET"), "Carrefour Market");
  assert.strictEqual(cleanMerchantName("PRLV SEPA SPOTIFY AB"), "Spotify Ab");
});

test("cloudSync normalise les régularisations et résout l'avatar utilisateur", () => {
  const normalized = normalizeUserFinancialPayload({
    transactions: [
      {
        id: "tx-1",
        name: "Ajustement",
        type: "Régularisation",
        amount: 50,
        date: "2026-04-01",
        month: "2026-04",
      },
    ],
  });
  assert.strictEqual(normalized.transactions[0].type, "Autre");
  assert.strictEqual(normalized.transactions[0].isInternalTransfer, true);

  const merged = mergeCloudAndLocalData(
    {
      transactions: [],
      accounts: [],
      learningRules: {},
      settings: {
        monthlyCap: null,
        incomeSettings: { salary: 0, aids: 0, autoApply: false },
        categoryBudgets: {},
      },
    },
    null
  );
  assert.ok(Array.isArray(merged.transactions));
  assert.strictEqual(resolveUserAvatarUrl({ photoURL: "https://example.com/a.png" }), "https://example.com/a.png");
});
