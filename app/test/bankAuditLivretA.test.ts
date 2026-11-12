import test from "node:test";
import assert from "node:assert/strict";
import {
  deduplicateCrossAccountBankTransactions,
  cleanDatabaseDuplicates,
} from "../src/lib/bankDeduplication";
import {
  normalizeEnableBankingTransactions,
  mapCashAccountType,
  EnableBankingTransaction,
} from "../src/lib/enableBanking";
import {
  resolveBankAccountDisplayName,
  isSavingsAccountInfo,
} from "../src/lib/bankFormatting";
import { categorizeLocally } from "../src/lib/categorization";
import {
  flagInterAccountTransfers,
  reconcileBankAccounts,
} from "../src/lib/bankPipeline";
import { readLocalFinancialData } from "../src/lib/cloudSync";
import { Transaction } from "../src/lib/types";

test("Enable Banking : extraction MCC, contrepartie, solde après opération, rawLabel dédupliqué et ID scopé par sous-compte", () => {
  const ebTx: EnableBankingTransaction = {
    entry_reference: "REF-CARREFOUR-01",
    booking_date: "2026-11-10",
    transaction_amount: { amount: "42.80", currency: "EUR" },
    credit_debit_indicator: "DBIT",
    merchant_category_code: "5411",
    creditor: { name: "CARREFOUR CITY" },
    remittance_information: ["CARREFOUR CITY", "CB CARREFOUR CITY 75011 PARIS"],
    note: "Courses semaine",
    balance_after_transaction: {
      balance_amount: { amount: "1234.56", currency: "EUR" },
    },
  };

  const caccRows = normalizeEnableBankingTransactions([ebTx], "Compte courant", "uid-cacc-001");
  const svgsRows = normalizeEnableBankingTransactions([ebTx], "Livret A", "uid-svgs-002");

  assert.equal(caccRows.length, 1);
  assert.equal(caccRows[0].mcc, "5411");
  assert.equal(caccRows[0].counterpartyName, "CARREFOUR CITY");
  assert.equal(caccRows[0].balanceAfterTransaction, 1234.56);
  assert.ok(caccRows[0].rawLabel?.includes("MCC 5411"));
  assert.ok(caccRows[0].rawLabel?.includes("Courses semaine"));
  const rawSegments = (caccRows[0].rawLabel || "").split(" | ");
  assert.equal(rawSegments.filter((s) => s.toLowerCase() === "carrefour city").length, 1);
  assert.notEqual(caccRows[0].id, svgsRows[0].id, "Les IDs générés doivent être scopés par sous-compte");
});

test("Dédoublonnage multi-comptes : miroir CARD vs CACC à ±2 jours et identifiant bancaire commun entre sous-comptes", () => {
  const sameIdSameSubDup = deduplicateCrossAccountBankTransactions(
    [
      {
        id: "eb_a1_1",
        date: "2026-11-10",
        label: "UBER EATS",
        amount: -24.5,
        account: "Compte courant",
        bankAccountUid: "uid-cacc",
        bankTransactionId: "shared-eb-id-99",
      },
      {
        id: "eb_a2_1",
        date: "2026-11-10",
        label: "CARTE UBER EATS PARIS",
        amount: -24.5,
        account: "Carte bancaire",
        bankAccountUid: "uid-card",
        bankTransactionId: "shared-eb-id-99",
      },
    ],
    [
      { uid: "uid-cacc", cashAccountType: "CACC" },
      { uid: "uid-card", cashAccountType: "CARD" },
    ]
  );

  assert.equal(sameIdSameSubDup.length, 1);
  assert.equal(sameIdSameSubDup[0].bankAccountUid, "uid-cacc");

  const cardDriftMirror = deduplicateCrossAccountBankTransactions(
    [
      {
        id: "eb_card_only",
        date: "2026-11-08",
        label: "CARTE FNAC",
        amount: -59.9,
        account: "Carte bancaire",
        bankAccountUid: "uid-card",
      },
      {
        id: "eb_cacc_main",
        date: "2026-11-10",
        label: "PAIEMENT CB FNAC",
        amount: -59.9,
        account: "Compte courant",
        bankAccountUid: "uid-cacc",
      },
    ],
    [
      { uid: "uid-card", cashAccountType: "CARD" },
      { uid: "uid-cacc", cashAccountType: "CACC" },
    ]
  );

  assert.equal(cardDriftMirror.length, 1);
  assert.equal(cardDriftMirror[0].bankAccountUid, "uid-cacc");

  // Un remboursement (+50) et un achat (-50) portant le même entryReference ne doivent pas fusionner
  const signedClean = cleanDatabaseDuplicates([
    {
      id: "eb_debit",
      date: "2026-11-10",
      month: "2026-11",
      name: "Amazon",
      type: "Shopping & Mode",
      amount: -50,
      source: "bank",
      bankTransactionId: "REF-SAME-2",
    },
    {
      id: "eb_refund",
      date: "2026-11-11",
      month: "2026-11",
      name: "Amazon",
      type: "Shopping & Mode",
      amount: 50,
      source: "bank",
      bankTransactionId: "REF-SAME-2",
    },
  ]);
  assert.equal(signedClean.cleanedTransactions.length, 2);
});

test("Détection Livret A & épargne vs faux positifs de catégorisation", () => {
  assert.equal(
    resolveBankAccountDisplayName({
      name: "BoursoBank",
      product: "Livret A",
      cashAccountType: "SVGS",
    }),
    "Livret A"
  );
  assert.equal(
    resolveBankAccountDisplayName({
      name: "Compte BoursoBank",
      cashAccountType: "SVGS",
    }),
    "Livret d'épargne"
  );
  assert.equal(mapCashAccountType("SVGS"), "Livret d'épargne");
  assert.equal(isSavingsAccountInfo({ name: "Livret A", cashAccountType: "SVGS" }), true);

  // Intérêts Livret A positifs -> Revenus & Aides (jamais Virement interne)
  const interestCat = categorizeLocally({
    label: "Intérêts créditeurs annuels Livret A",
    amount: 184.5,
  });
  assert.equal(interestCat.category, "Revenus & Aides");

  // Faux positifs Orange (fruit/jus) & Total (total commande) évités vs vrai station Total
  assert.notEqual(
    categorizeLocally({ label: "Jus d'orange pressé", amount: -4.5 }).category,
    "Abonnements & Forfaits"
  );
  assert.notEqual(
    categorizeLocally({ label: "Total commande librairie", amount: -19 }).category,
    "Transports"
  );
  assert.equal(
    categorizeLocally({ label: "Total Access A6", amount: -62 }).category,
    "Transports"
  );

  // flagInterAccountTransfers ne neutralise pas les intérêts de livret positifs
  const checkingOut: Transaction = {
    id: "tx-chk-1",
    date: "2026-12-31",
    month: "2026-12",
    name: "Retrait / dépense",
    type: "Autre",
    amount: -184.5,
    source: "bank",
    bankAccountUid: "uid-cacc",
  };
  const livretInterest: Transaction = {
    id: "tx-int-1",
    date: "2026-12-31",
    month: "2026-12",
    name: "Intérêts Livret A",
    type: "Revenus & Aides",
    amount: 184.5,
    source: "bank",
    bankAccountUid: "uid-livret-a",
  };
  const flaggedCount = flagInterAccountTransfers([checkingOut, livretInterest], "2027-01-01T00:00:00.000Z");
  assert.equal(flaggedCount, 0);
  assert.equal(livretInterest.type, "Revenus & Aides");
});

test("reconcileBankAccounts : persiste Livret A même avec solde manquant puis met à jour en direct sans perdre le renommage", () => {
  const initialBalances = new Map([
    ["uid-cacc", { amount: 2450.3, currency: "EUR", balanceType: "CLAV" }],
  ]);

  const initialAccounts = reconcileBankAccounts({
    sessionAccounts: [
      { uid: "uid-cacc", name: "Compte BoursoBank", cashAccountType: "CACC", iban: "FR760001234" },
      { uid: "uid-livret-a", name: "BoursoBank", product: "Livret A", cashAccountType: "SVGS" },
    ],
    balanceDetails: initialBalances,
    aspspLabel: "BoursoBank",
    nowIso: "2026-11-12T10:00:00.000Z",
  });

  assert.equal(initialAccounts.length, 2);
  const checking = initialAccounts.find((a) => a.bankAccountUid === "uid-cacc");
  const livretA = initialAccounts.find((a) => a.bankAccountUid === "uid-livret-a");
  assert.ok(checking && livretA);
  assert.equal(checking.name, "Compte courant");
  assert.equal(checking.initialBalance, 2450.3);
  assert.equal(checking.isLiveBalance, true);
  assert.equal(livretA.name, "Livret A");
  assert.equal(livretA.type, "Livret d'épargne");
  assert.equal(livretA.initialBalance, 0);
  assert.equal(livretA.isLiveBalance, false);

  // L'utilisateur renomme son Livret A, puis une synchro ultérieure renvoie le solde
  const customized = initialAccounts.map((a) =>
    a.bankAccountUid === "uid-livret-a" ? { ...a, name: "Livret A Épargne Sécurité" } : a
  );
  const refreshedBalances = new Map([
    ["uid-cacc", { amount: 2390.0, currency: "EUR", balanceType: "CLAV" }],
    ["uid-livret-a", { amount: 8210.5, currency: "EUR", balanceType: "CLAV" }],
  ]);

  const refreshed = reconcileBankAccounts({
    sessionAccounts: [
      { uid: "uid-cacc", name: "Compte BoursoBank", cashAccountType: "CACC" },
      { uid: "uid-livret-a", name: "BoursoBank", product: "Livret A", cashAccountType: "SVGS" },
    ],
    balanceDetails: refreshedBalances,
    existingAccounts: customized,
    aspspLabel: "BoursoBank",
    nowIso: "2026-11-12T12:00:00.000Z",
  });

  const livretRefreshed = refreshed.find((a) => a.bankAccountUid === "uid-livret-a");
  assert.ok(livretRefreshed);
  assert.equal(livretRefreshed.name, "Livret A Épargne Sécurité");
  assert.equal(livretRefreshed.initialBalance, 8210.5);
  assert.equal(livretRefreshed.isLiveBalance, true);
  assert.equal(livretRefreshed.balanceUpdatedAt, "2026-11-12T12:00:00.000Z");
});

test("readLocalFinancialData : ne fabrique pas Date.now() à vide (retourne époque puis krona_last_updated_at)", () => {
  const prevWindow = (globalThis as Record<string, unknown>).window;
  const prevStorage = (globalThis as Record<string, unknown>).localStorage;
  const backing = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => backing.get(k) ?? null,
    setItem: (k: string, v: string) => {
      backing.set(k, v);
    },
    removeItem: (k: string) => {
      backing.delete(k);
    },
  };

  try {
    (globalThis as Record<string, unknown>).window = {};
    (globalThis as Record<string, unknown>).localStorage = mockStorage;

    const emptyData = readLocalFinancialData();
    assert.equal(emptyData.updatedAt, "1970-01-01T00:00:00.000Z");

    backing.set("krona_last_updated_at", "2026-11-12T08:30:00.000Z");
    const stampedData = readLocalFinancialData();
    assert.equal(stampedData.updatedAt, "2026-11-12T08:30:00.000Z");
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      (globalThis as Record<string, unknown>).window = prevWindow;
    }
    if (prevStorage === undefined) {
      delete (globalThis as Record<string, unknown>).localStorage;
    } else {
      (globalThis as Record<string, unknown>).localStorage = prevStorage;
    }
  }
});
