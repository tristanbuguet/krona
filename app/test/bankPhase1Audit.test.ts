import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import {
  createAuthSession,
  normalizeEnableBankingTransactions,
  type EnableBankingTransaction,
} from "../src/lib/enableBanking";
import {
  executeBankIngestionPipeline,
  reconcileBankAccounts,
} from "../src/lib/bankPipeline";
import {
  categorizeLocally,
  mapMccToCategory,
} from "../src/lib/categorization";
import { mergeTransactionsLossless } from "../src/lib/cloudSync";
import {
  isAidTransaction,
  isSalaryTransaction,
  type AccountInfo,
  type BankSessionInfo,
  type LearningRuleMap,
  type Transaction,
} from "../src/lib/types";

const { privateKey: TEST_PRIVATE_KEY } = crypto.generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
});

test("Phase 1 — Déduplication salaire : aucune duplication lors d'un décalage de date ±1–2j ou enrichissement de libellé (avec et sans entry_reference)", async () => {
  // Cas A : même entry_reference + bankAccountHash malgré un changement de date_booking et enrichissement debtor.name
  const existingSalaryWithRef: Transaction = {
    id: "eb_salary_2026_11_01",
    date: "2026-11-01",
    month: "2026-11",
    name: "Virement Societe",
    rawName: "VIR SEPA SOCIETE",
    amount: 2450,
    type: "Revenus & Aides",
    source: "bank",
    account: "BoursoBank",
    bankAccountUid: "uid-cacc-old",
    bankAccountHash: "hash-cacc-perm-1",
    bankTransactionId: "REF-SAL-2026-11",
    updatedAt: "2026-11-01T09:00:00.000Z",
  };

  const incomingSalaryRefShift = normalizeEnableBankingTransactions(
    [
      {
        entry_reference: "REF-SAL-2026-11",
        booking_date: "2026-11-02",
        credit_debit_indicator: "CRDT",
        status: "BOOK",
        transaction_amount: { amount: "2450.00", currency: "EUR" },
        debtor: { name: "SAS ACME EMPLOYEUR FRANCE" },
        remittance_information: ["VIR SEPA SALAIRE NOVEMBRE ACME"],
      } satisfies EnableBankingTransaction,
    ],
    "Compte Courant BoursoBank",
    "uid-cacc-new",
    "hash-cacc-perm-1"
  );

  const resWithRef = await executeBankIngestionPipeline({
    rawTransactions: incomingSalaryRefShift,
    existingTransactions: [existingSalaryWithRef],
    learningRules: {},
    aspspLabel: "BoursoBank",
    skipAiEnrichment: true,
    enableSandboxFallback: false,
  });

  assert.equal(resWithRef.deduplicatedNewTransactions.length, 0);
  assert.equal(resWithRef.allMergedTransactions.length, 1);

  // Cas B : même salaire sans entry_reference commun, date décalée de +2 jours et libellé enrichi -> Priority 4 credit drift guard
  const existingSalaryNoRef: Transaction = {
    id: "eb_salary_no_ref_1",
    date: "2026-11-28",
    month: "2026-11",
    name: "Galeries Lafayette",
    rawName: "VIR SEPA GALERIES LA",
    amount: 1318.45,
    type: "Revenus & Aides",
    source: "bank",
    account: "BoursoBank",
    bankAccountHash: "hash-cacc-perm-1",
    updatedAt: "2026-11-28T08:00:00.000Z",
  };

  const incomingSalaryNoRef = normalizeEnableBankingTransactions(
    [
      {
        booking_date: "2026-11-30",
        credit_debit_indicator: "CRDT",
        status: "BOOK",
        transaction_amount: { amount: "1318.45", currency: "EUR" },
        debtor: { name: "SOCIETE ANONYME DES GALERIES LAFAYETTE" },
        remittance_information: ["PAIE NOVEMBRE GALERIES LAFAYETTE"],
      } satisfies EnableBankingTransaction,
    ],
    "BoursoBank",
    "uid-cacc-new",
    "hash-cacc-perm-1"
  );

  const resNoRef = await executeBankIngestionPipeline({
    rawTransactions: incomingSalaryNoRef,
    existingTransactions: [existingSalaryNoRef],
    learningRules: {},
    aspspLabel: "BoursoBank",
    skipAiEnrichment: true,
    enableSandboxFallback: false,
  });

  assert.equal(resNoRef.deduplicatedNewTransactions.length, 0);
  assert.equal(resNoRef.allMergedTransactions.length, 1);
});

test("Phase 1 — Ré-authentification BoursoBank (uid tournant, identificationHash permanent) : 0 doublon de compte et 0 doublon d'opération", async () => {
  const existingAccounts: AccountInfo[] = [
    {
      id: "eb_acc_uid-session-1",
      name: "BoursoBank •••• 1234",
      bank: "BoursoBank",
      type: "Compte courant",
      initialBalance: 1420.5,
      accountNumber: "•••• 1234",
      source: "bank",
      bankAccountUid: "uid-session-1",
      bankAccountHash: "perm-hash-courant-001",
      isLiveBalance: true,
    },
  ];

  const newSessionAccounts: BankSessionInfo["accounts"] = [
    {
      uid: "uid-session-2-rotated",
      identificationHash: "perm-hash-courant-001",
      iban: "FR7640618802500004012341234",
      name: "Compte Bancaire",
      product: "Compte Courant",
      cashAccountType: "CACC",
      currency: "EUR",
      balance: 1850.75,
    },
  ];

  const reconciled = reconcileBankAccounts({
    sessionAccounts: newSessionAccounts,
    balanceDetails: new Map([
      ["uid-session-2-rotated", { amount: 1850.75, currency: "EUR", balanceType: "ITBD", updatedAt: "2026-11-18T10:00:00.000Z" }],
    ]),
    existingAccounts,
    previousSessionAccountUids: ["uid-session-1"],
    previousSessionAccountHashes: ["perm-hash-courant-001"],
    aspspLabel: "BoursoBank",
    nowIso: "2026-11-18T10:05:00.000Z",
    replaceStaleSessionAccounts: true,
  });

  assert.equal(reconciled.length, 1);
  assert.equal(reconciled[0].id, "eb_acc_uid-session-1");
  assert.equal(reconciled[0].bankAccountUid, "uid-session-2-rotated");
  assert.equal(reconciled[0].bankAccountHash, "perm-hash-courant-001");
  assert.equal(reconciled[0].initialBalance, 1850.75);

  const existingTx: Transaction = {
    id: "eb_existing_monoprix",
    date: "2026-11-15",
    month: "2026-11",
    name: "Monoprix",
    rawName: "CARTE 15/11 MONOPRIX",
    amount: -42.3,
    type: "Alimentation & Courses",
    source: "bank",
    account: "BoursoBank •••• 1234",
    bankAccountUid: "uid-session-1",
    bankAccountHash: "perm-hash-courant-001",
    bankTransactionId: "ENTRY-MONOP-99",
  };

  const reauthIncoming = normalizeEnableBankingTransactions(
    [
      {
        entry_reference: "ENTRY-MONOP-99",
        booking_date: "2026-11-15",
        credit_debit_indicator: "DBIT",
        status: "BOOK",
        transaction_amount: { amount: "42.30", currency: "EUR" },
        remittance_information: ["CARTE 15/11 MONOPRIX PARIS"],
      },
    ],
    reconciled[0].name,
    "uid-session-2-rotated",
    "perm-hash-courant-001"
  );

  const mergedRes = await executeBankIngestionPipeline({
    rawTransactions: reauthIncoming,
    existingTransactions: [existingTx],
    learningRules: {},
    aspspLabel: "BoursoBank",
    skipAiEnrichment: true,
    enableSandboxFallback: false,
  });

  assert.equal(mergedRes.deduplicatedNewTransactions.length, 0);
  assert.equal(mergedRes.allMergedTransactions.length, 1);
});

test("Phase 1 — Purge automatique des anciennes opérations CSV dans executeBankIngestionPipeline et mergeTransactionsLossless", async () => {
  const csvLegacy1: Transaction = {
    id: "bourso_2026-10-01_-19.99_netflix_1",
    date: "2026-10-01",
    month: "2026-10",
    name: "Netflix",
    amount: -19.99,
    type: "Abonnements & Forfaits",
    source: "csv",
  };
  const csvLegacy2: Transaction = {
    id: "ce_2026-10-02_-5.00_boulangerie_1",
    date: "2026-10-02",
    month: "2026-10",
    name: "Boulangerie",
    amount: -5.0,
    type: "Alimentation & Courses",
  };
  const existingBank: Transaction = {
    id: "eb_existing_keep_1",
    date: "2026-11-10",
    month: "2026-11",
    name: "Franprix",
    amount: -24.1,
    type: "Alimentation & Courses",
    source: "bank",
  };

  const cloudMerged = mergeTransactionsLossless([csvLegacy1, csvLegacy2, existingBank], []);
  assert.equal(cloudMerged.length, 1);
  assert.equal(cloudMerged[0].id, "eb_existing_keep_1");

  const pipelineRes = await executeBankIngestionPipeline({
    rawTransactions: [],
    existingTransactions: [csvLegacy1, csvLegacy2, existingBank],
    learningRules: {},
    aspspLabel: "BoursoBank",
    skipAiEnrichment: true,
    enableSandboxFallback: false,
  });

  assert.equal(pipelineRes.purgedCsvCount, 2);
  assert.equal(pipelineRes.allMergedTransactions.length, 1);
  assert.equal(pipelineRes.allMergedTransactions[0].id, "eb_existing_keep_1");
});

test("Phase 1 — Mapping déterministe ISO 18245 MCC sans appel IA", async () => {
  assert.equal(mapMccToCategory("5411", -50)?.category, "Alimentation & Courses");
  assert.equal(mapMccToCategory("5812", -35)?.category, "Restos & Fast-Food");
  assert.equal(mapMccToCategory("5912", -18)?.category, "Santé & Soins");
  assert.equal(mapMccToCategory("4111", -2.5)?.category, "Transports");

  assert.equal(
    categorizeLocally({ label: "Marchand Alpha", rawLabel: "CB ALPHA", amount: -45, mcc: "5411" }).category,
    "Alimentation & Courses"
  );
  assert.equal(
    categorizeLocally({ label: "Marchand Beta", rawLabel: "CB BETA", amount: -28, mcc: "5812" }).category,
    "Restos & Fast-Food"
  );
  assert.equal(
    categorizeLocally({ label: "Officine Gamma", rawLabel: "CB GAMMA", amount: -16, mcc: "5912" }).category,
    "Santé & Soins"
  );
  assert.equal(
    categorizeLocally({ label: "Station Delta", rawLabel: "CB DELTA", amount: -12, mcc: "4111" }).category,
    "Transports"
  );

  let aiCalls = 0;
  const pipelineRes = await executeBankIngestionPipeline({
    rawTransactions: [
      { id: "eb_mcc_5411", date: "2026-11-12", month: "2026-11", label: "Commerce Xyz 1", rawLabel: "CB XYZ 1", amount: -40, mcc: "5411", source: "bank" },
      { id: "eb_mcc_5812", date: "2026-11-13", month: "2026-11", label: "Commerce Xyz 2", rawLabel: "CB XYZ 2", amount: -22, mcc: "5812", source: "bank" },
      { id: "eb_mcc_5912", date: "2026-11-14", month: "2026-11", label: "Commerce Xyz 3", rawLabel: "CB XYZ 3", amount: -14, mcc: "5912", source: "bank" },
      { id: "eb_mcc_4111", date: "2026-11-15", month: "2026-11", label: "Commerce Xyz 4", rawLabel: "CB XYZ 4", amount: -9.5, mcc: "4111", source: "bank" },
    ],
    existingTransactions: [],
    learningRules: {},
    aspspLabel: "BoursoBank",
    aiCategorizer: async () => {
      aiCalls += 1;
      return new Map();
    },
    enableSandboxFallback: false,
  });

  assert.equal(aiCalls, 0);
  assert.equal(pipelineRes.allMergedTransactions.find((t) => t.id === "eb_mcc_5411")?.type, "Alimentation & Courses");
  assert.equal(pipelineRes.allMergedTransactions.find((t) => t.id === "eb_mcc_5812")?.type, "Restos & Fast-Food");
  assert.equal(pipelineRes.allMergedTransactions.find((t) => t.id === "eb_mcc_5912")?.type, "Santé & Soins");
  assert.equal(pipelineRes.allMergedTransactions.find((t) => t.id === "eb_mcc_4111")?.type, "Transports");
});

test("Phase 1 — Isolation par sens (débit/crédit) des règles apprises : Galeries Lafayette débit ne corrompt pas le salaire crédit", () => {
  const rules: LearningRuleMap = {
    "Galeries Lafayette": {
      categorie: "Shopping & Mode",
      isSubscription: false,
      source: "user_manual",
      direction: "debit",
    },
  };

  const debitRes = categorizeLocally({
    label: "Galeries Lafayette",
    rawLabel: "PAIEMENT CB GALERIES LAFAYETTE",
    amount: -89.9,
    cache: rules,
  });
  assert.equal(debitRes.category, "Shopping & Mode");

  const salaryCreditRes = categorizeLocally({
    label: "Galeries Lafayette",
    rawLabel: "VIR SEPA SALAIRE SOCIETE ANONYME DES GALERIES LAFAYETTE",
    amount: 1318.45,
    cache: rules,
  });
  assert.equal(salaryCreditRes.category, "Revenus & Aides");
});

test("Phase 1 — Comptes live Enable Banking : Courant + Livret A + Livret Bourso+ réconciliés avec solde en direct", () => {
  const reconciled = reconcileBankAccounts({
    sessionAccounts: [
      {
        uid: "acc-cacc",
        identificationHash: "hash-cacc",
        iban: "FR7640618802500004011112222",
        name: "Compte courant",
        product: "Compte Bancaire BoursoBank",
        cashAccountType: "CACC",
        currency: "EUR",
      },
      {
        uid: "acc-livret-a",
        identificationHash: "hash-livret-a",
        iban: "FR7640618802500004033334444",
        name: "Livret A",
        product: "Livret A",
        cashAccountType: "SVGS",
        currency: "EUR",
      },
      {
        uid: "acc-bourso-plus",
        identificationHash: "hash-bourso-plus",
        iban: "FR7640618802500004055556666",
        name: "Compte sur Livret",
        product: "Livret Bourso+",
        cashAccountType: "SVGS",
        currency: "EUR",
      },
    ],
    balanceDetails: new Map([
      ["acc-cacc", { amount: 2345.67, currency: "EUR", balanceType: "CLBD", updatedAt: "2026-11-18T11:00:00.000Z" }],
      ["acc-livret-a", { amount: 12000.0, currency: "EUR", balanceType: "CLBD", updatedAt: "2026-11-18T11:00:00.000Z" }],
      ["acc-bourso-plus", { amount: 8500.5, currency: "EUR", balanceType: "CLBD", updatedAt: "2026-11-18T11:00:00.000Z" }],
    ]),
    existingAccounts: [],
    aspspLabel: "BoursoBank",
    nowIso: "2026-11-18T11:05:00.000Z",
  });

  assert.equal(reconciled.length, 3);
  const byUid = new Map(reconciled.map((a) => [a.bankAccountUid, a]));

  assert.equal(byUid.get("acc-cacc")?.isLiveBalance, true);
  assert.equal(byUid.get("acc-cacc")?.initialBalance, 2345.67);
  assert.equal(byUid.get("acc-cacc")?.type, "Compte courant");

  assert.equal(byUid.get("acc-livret-a")?.isLiveBalance, true);
  assert.equal(byUid.get("acc-livret-a")?.initialBalance, 12000);
  assert.equal(byUid.get("acc-livret-a")?.type, "Livret d'épargne");
  assert.equal(byUid.get("acc-livret-a")?.name, "Livret A");

  assert.equal(byUid.get("acc-bourso-plus")?.isLiveBalance, true);
  assert.equal(byUid.get("acc-bourso-plus")?.initialBalance, 8500.5);
  assert.equal(byUid.get("acc-bourso-plus")?.type, "Livret d'épargne");
  assert.ok(byUid.get("acc-bourso-plus")?.name.includes("Bourso+"));
});

test("Phase 1 — Règles comptables strictes : CPAM/Ameli réduit Santé & Soins, et VIR SEPA générique d'un ami != salaire", () => {
  const cpamTx: Transaction = {
    id: "eb_cpam_35",
    date: "2026-11-10",
    month: "2026-11",
    name: "Cpam Ameli",
    rawName: "VIR SEPA REMBOURSEMENT CPAM AMELI PARIS",
    amount: 35,
    type: "Santé & Soins",
    source: "bank",
  };
  assert.equal(isAidTransaction(cpamTx), false);
  const cpamCat = categorizeLocally({
    label: cpamTx.name,
    rawLabel: cpamTx.rawName,
    amount: cpamTx.amount,
  });
  assert.equal(cpamCat.category, "Santé & Soins");

  const friendVirTx: Transaction = {
    id: "eb_friend_vir_50",
    date: "2026-11-12",
    month: "2026-11",
    name: "Paul Martin",
    rawName: "VIR SEPA RECU PAUL MARTIN RESTAURANT",
    amount: 50,
    type: "Autre",
    source: "bank",
  };
  assert.equal(isSalaryTransaction(friendVirTx, 2500), false);
});

test("Phase 1 — Consentement Enable Banking BoursoBank : durée valid_until ~179 jours", async () => {
  const originalKey = process.env.ENABLE_BANKING_PRIVATE_KEY;
  const originalFetch = globalThis.fetch;
  process.env.ENABLE_BANKING_PRIVATE_KEY = TEST_PRIVATE_KEY;

  let capturedValidUntil: string | undefined;
  globalThis.fetch = async (_url: unknown, init?: RequestInit): Promise<Response> => {
    const body = JSON.parse(String(init?.body)) as { access?: { valid_until?: string } };
    capturedValidUntil = body.access?.valid_until;
    return new Response(
      JSON.stringify({ url: "https://tilisy.enablebanking.com/mock-bourso", authorization_id: "auth-bourso-179" }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  };

  try {
    const beforeMs = Date.now();
    await createAuthSession("Boursorama Banque", "https://example.com/api/bank/callback", "state-1", "FR");
    assert.ok(capturedValidUntil);
    const validMs = new Date(capturedValidUntil).getTime();
    const diffDays = (validMs - beforeMs) / (1000 * 60 * 60 * 24);
    assert.ok(diffDays >= 178 && diffDays <= 180, `Durée attendue ~179 jours, reçu ${diffDays.toFixed(2)} jours`);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey !== undefined) {
      process.env.ENABLE_BANKING_PRIVATE_KEY = originalKey;
    } else {
      delete process.env.ENABLE_BANKING_PRIVATE_KEY;
    }
  }
});
