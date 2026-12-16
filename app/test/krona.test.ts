import test from "node:test";
import assert from "node:assert";
import { cleanMerchantName, categorizeLocally, buildManualLearningRulesForCorrection } from "../src/lib/categorization";
import { getEffectiveExclusionRules } from "../src/lib/settings";
import { executeBankIngestionPipeline } from "../src/lib/bankPipeline";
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

test("Registre unique des catégories : dépenses (dont Loisirs, Remboursements, Autre) + Revenus", () => {
  assert.strictEqual(EXPENSE_CATEGORY_KEYS.includes("loisirs"), true);
  assert.strictEqual(EXPENSE_CATEGORY_KEYS.includes("remboursements"), true);
  assert.strictEqual(EXPENSE_CATEGORY_KEYS.includes("autre"), true);
  assert.strictEqual(OFFICIAL_CATEGORIES.includes("Loisirs"), true);
  assert.strictEqual(OFFICIAL_CATEGORIES.includes("Proches"), true);
  assert.strictEqual(OFFICIAL_CATEGORIES.includes("Autre"), true);
  assert.strictEqual(OFFICIAL_CATEGORIES.includes("Revenus"), true);
  assert.strictEqual(CATEGORIES.loisirs.type, "expense");
  assert.strictEqual(CATEGORIES.remboursements.type, "expense");
  assert.strictEqual(CATEGORIES.revenus.type, "income");

  // Rétrocompatibilité des anciens libellés v1
  assert.strictEqual(resolveCategoryKey("Alimentation & Courses"), "courses");
  assert.strictEqual(resolveCategoryKey("Restos & Fast-Food"), "restaurants");
  assert.strictEqual(resolveCategoryKey("Sorties & Soirées"), "loisirs");
  assert.strictEqual(resolveCategoryKey("Virements proches & Remboursements"), "remboursements");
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
  assert.strictEqual(merged.transactions.length >= 0, true);
  assert.strictEqual(resolveUserAvatarUrl({ photoURL: "https://example.com/a.png" }), "https://example.com/a.png");
});

// Réglage « Mes noms » fictif : aucun nom réel dans les tests.
const OWNER_NAMES = ["Camille Titulaire"];
const OWNER_RULES = getEffectiveExclusionRules({ exclusionRules: [], ownerNames: OWNER_NAMES });

test("Virements internes vs remboursements à des amis vs avoirs commerçants", () => {
  // 1. Virements internes propres (strictement exclus)
  for (const label of [
    "Virement depuis BoursoBank",
    "Virement vers Livret A",
    "VIR SEPA LDDS",
    "Virement PEA BoursoBank",
    "VIR SEPA CAMILLE TITULAIRE",
  ]) {
    assert.strictEqual(
      isInternalTransferTransaction({ name: label, rawLabel: label, type: "Autre" }, OWNER_RULES),
      true,
      `Doit exclure le virement interne : ${label}`
    );
    const cat = categorizeLocally({ label, rawLabel: label, amount: -100, ownerNames: OWNER_NAMES });
    assert.strictEqual(cat.isInternalTransfer, true, `categorizeLocally doit exclure : ${label}`);
  }

  // 2. Virements à des amis (classés automatiquement en Remboursements, jamais exclus)
  for (const friendLabel of [
    "VIR INST INES DABERNAT",
    "VIR INST ILAN SARRANTONIO",
    "VIR INST ROMAIN NOLLINGER",
    "VIR SEPA CLAIRE MARTIN",
  ]) {
    assert.strictEqual(
      isInternalTransferTransaction({ name: friendLabel, rawLabel: friendLabel, type: "Autre" }),
      false,
      `Ne doit pas exclure le virement ami : ${friendLabel}`
    );
    const cat = categorizeLocally({ label: friendLabel, rawLabel: friendLabel, amount: -25 });
    assert.strictEqual(cat.isInternalTransfer, false);
    assert.strictEqual(Boolean(cat.excludeFromSpending), false);
    assert.strictEqual(cat.categoryKey, "remboursements");
    assert.strictEqual(cat.category, "Proches");
  }

  // 3. Avoir carte commerçant classé dans sa catégorie de dépense et jamais en Revenus
  const avoirZara = categorizeLocally({
    label: "Avoir Zara",
    rawLabel: "AVOIR 02/12/26 ZARA.COM",
    amount: 51.9,
  });
  assert.strictEqual(avoirZara.categoryKey, "shopping");
  assert.strictEqual(avoirZara.category, "Shopping");
  assert.strictEqual(avoirZara.isInternalTransfer, false);

  const rembSncf = categorizeLocally({
    label: "Remboursement SNCF",
    rawLabel: "REMBOURSEMENT 04/12/26 SNCF CONNECT",
    amount: 42.0,
  });
  assert.strictEqual(rembSncf.categoryKey, "transports");
  assert.strictEqual(rembSncf.isInternalTransfer, false);

  const avoirGaleries = categorizeLocally({
    label: "Avoir Galeries Lafayette",
    rawLabel: "AVOIR 05/12/26 GALERIES LAFAYETTE",
    amount: 75.0,
  });
  assert.strictEqual(avoirGaleries.categoryKey, "shopping");
});

test("Pipeline bancaire : virements amis classés en Remboursements et apprentissage manuel prioritaire", async () => {
  const aiSeenIds: string[] = [];
  const res1 = await executeBankIngestionPipeline({
    rawTransactions: [
      {
        id: "tx-friend-1",
        date: "2026-12-10",
        label: "VIR INST INES DABERNAT",
        rawLabel: "VIR INST INES DABERNAT",
        amount: -24.5,
      },
      {
        id: "tx-self-1",
        date: "2026-12-10",
        label: "VIR SEPA CAMILLE TITULAIRE",
        rawLabel: "VIR SEPA CAMILLE TITULAIRE",
        amount: -200,
      },
    ],
    ownerNames: OWNER_NAMES,
    enableSandboxFallback: false,
    aiCategorizer: async (items) => {
      for (const it of items) aiSeenIds.push(it.id);
      return new Map();
    },
  });

  // Le virement ami est immédiatement classé en Remboursements sans appel IA ni exclusion
  assert.deepStrictEqual(aiSeenIds, []);
  const friendTx = res1.allMergedTransactions.find((t) => t.id === "tx-friend-1");
  const selfTx = res1.allMergedTransactions.find((t) => t.id === "tx-self-1");
  assert.strictEqual(friendTx?.type, "Proches");
  assert.strictEqual(friendTx?.categoryKey, "remboursements");
  assert.strictEqual(friendTx?.isInternalTransfer, false);
  assert.strictEqual(Boolean(friendTx?.excludeFromSpending), false);
  assert.strictEqual(selfTx?.isInternalTransfer, true);

  // Reclassement manuel en Loisirs -> appris pour les prochains virements à cette amie
  const manualRules = buildManualLearningRulesForCorrection({
    originalName: friendTx?.name || "Ines Dabernat",
    originalRawLabel: "VIR INST INES DABERNAT",
    nextMerchantName: "Ines Dabernat",
    categoryKey: "loisirs",
    amount: -24.5,
    nowIso: "2026-12-11T10:00:00.000Z",
  });

  const catNext = categorizeLocally({
    label: "Ines Dabernat",
    rawLabel: "VIR INST INES DABERNAT",
    amount: -18,
    cache: manualRules,
  });
  assert.strictEqual(catNext.category, "Loisirs");
  assert.strictEqual(catNext.isInternalTransfer, false);
});
