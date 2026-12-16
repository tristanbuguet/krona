import test from "node:test";
import assert from "node:assert/strict";
import { roundPercentagesTo100 } from "../src/lib/format";
import {
  applyOperationOverrides,
  computeHomeData,
  computeInvestmentsData,
  computeOperationsMeta,
  getAvailableMonths,
  toOperationItems,
} from "../src/lib/financialEngine";
import { SEED_ACCOUNTS, SEED_TRANSACTIONS } from "../src/lib/seedData";
import { DEFAULT_SETTINGS, type KronaSettings } from "../src/lib/settings";
import { createEmptyInvestmentsData, type InvestmentsData, type Transaction } from "../src/lib/types";

test("roundPercentagesTo100 garantit une somme exacte à 100 (0 et 1 décimale)", () => {
  const intPcts = roundPercentagesTo100([1170, 585, 348, 272, 190, 96, 34, 62], 0);
  assert.equal(
    intPcts.reduce((s, v) => s + v, 0),
    100
  );

  const decPcts = roundPercentagesTo100([13480, 4940, 3680, 2240], 1);
  const decSum = Math.round(decPcts.reduce((s, v) => s + v, 0) * 10) / 10;
  assert.equal(decSum, 100);

  assert.deepEqual(roundPercentagesTo100([0, 0], 0), [0, 0]);
});

test("Source unique : Home, Opérations et Investissements partagent exactement les mêmes totaux", () => {
  const settings = { ...DEFAULT_SETTINGS };
  const selectedMonth = "2026-04";
  const currentMonthKey = "2026-04";
  const referenceDateIso = "2026-04-14";

  const home = computeHomeData({
    transactions: SEED_TRANSACTIONS,
    accounts: SEED_ACCOUNTS,
    settings,
    selectedMonth,
    currentMonthKey,
    referenceDateIso,
  });

  const ops = toOperationItems(
    SEED_TRANSACTIONS,
    selectedMonth,
    settings.exclusionRules,
    referenceDateIso
  );
  const meta = computeOperationsMeta({
    transactions: SEED_TRANSACTIONS,
    settings,
    selectedMonth,
    currentMonthKey,
    referenceDateIso,
  });
  const inv = computeInvestmentsData({
    selectedMonth,
    settings,
  });

  // Dépenses Home === Dépenses Opérations === Somme S1..S4 (4 016 € en avril, dont 96 € de Loisirs)
  const opsDepenses = ops
    .filter((o) => !o.isExcluded && o.amount < 0)
    .reduce((s, o) => s + Math.abs(o.amount), 0);
  const weeklySum = meta.weeklyExpenses.reduce((s, w) => s + w.amount, 0);

  assert.equal(home.depense.value, 4016);
  assert.equal(Math.round(opsDepenses * 100) / 100, 4016);
  assert.equal(Math.round(weeklySum * 100) / 100, 4016);
  assert.equal(home.cashflowHeadline.depenses, 4016);
  assert.equal(home.cashflowHeadline.revenus, 6450);
  assert.equal(home.cashflowHeadline.net, 2434);

  // Le dernier point de Cashflow 6m et 1y est synchronisé sur avril
  const last6m = home.cashflowSeries["6m"][home.cashflowSeries["6m"].length - 1];
  assert.equal(last6m.depenses, 4016);
  assert.equal(last6m.net, 2434);

  // Investissements Home === Investissements page
  assert.equal(home.investissement.totalValue, inv.patrimoineInvesti.value);
  assert.equal(
    home.depense.segments.reduce((s, seg) => s + seg.sharePct, 0),
    100
  );
});

test("Règles métier : exclusionRules excluent les virements internes et Reste à vivre anticipe les charges non prélevées", () => {
  const customSettings: KronaSettings = {
    ...DEFAULT_SETTINGS,
    fixedCharges: [
      { id: "fc-1", label: "Loyer", amount: 980 },
      { id: "fc-2", label: "Assurance", amount: 190 }, // déjà prélevée via Assurance AXA en avril
      { id: "fc-3", label: "Emprunt", amount: 280 },
    ],
    exclusionRules: ["Livret A", "Revolut"],
  };

  const txs: Transaction[] = [
    ...SEED_TRANSACTIONS,
    {
      id: "avr-rev-transfer",
      name: "Virement Revolut",
      type: "Autre",
      categoryKey: "autre",
      amount: -500,
      date: "2026-04-12",
      month: "2026-04",
      accountId: "courant",
    },
  ];

  const home = computeHomeData({
    transactions: txs,
    accounts: SEED_ACCOUNTS,
    settings: customSettings,
    selectedMonth: "2026-04",
    currentMonthKey: "2026-04",
    referenceDateIso: "2026-04-14",
  });

  // "Livret A" (-300) et "Revolut" (-500) sont exclus des dépenses -> toujours 4 016 €
  assert.equal(home.depense.value, 4016);
  // Cashflow net = 2 434 € ; Loyer (980) + Emprunt (280) = 1 260 € non encore prélevés (Assurance AXA déjà débitée)
  assert.equal(home.cashflowHeadline.net, 2434);
  assert.equal(home.resteAVivre.remainingFixedCharges, 1260);
  assert.equal(home.resteAVivre.value, 2434 - 1260);

  // Si l'utilisateur retire "Revolut" des règles d'exclusion, les 500 € réapparaissent immédiatement
  const withoutRevolutRule = computeHomeData({
    transactions: txs,
    accounts: SEED_ACCOUNTS,
    settings: { ...customSettings, exclusionRules: ["Livret A"] },
    selectedMonth: "2026-04",
    currentMonthKey: "2026-04",
    referenceDateIso: "2026-04-14",
  });
  assert.equal(withoutRevolutRule.depense.value, 4516);
});

test("Dépenses / jour utilise les jours écoulés pour le mois en cours et jours complets pour un mois clôturé", () => {
  const metaCurrent = computeOperationsMeta({
    transactions: SEED_TRANSACTIONS,
    settings: DEFAULT_SETTINGS,
    selectedMonth: "2026-04",
    currentMonthKey: "2026-04",
    referenceDateIso: "2026-04-14",
  });
  assert.equal(metaCurrent.isCurrentMonth, true);
  assert.equal(metaCurrent.elapsedDays, 14);
  assert.equal(metaCurrent.daysInMonth, 30);

  const metaPast = computeOperationsMeta({
    transactions: SEED_TRANSACTIONS,
    settings: DEFAULT_SETTINGS,
    selectedMonth: "2026-03",
    currentMonthKey: "2026-04",
    referenceDateIso: "2026-04-14",
  });
  assert.equal(metaPast.isCurrentMonth, false);
  assert.equal(metaPast.elapsedDays, 31);
  assert.equal(metaPast.daysInMonth, 31);
});

test("Mois dynamiques et propagation des modifications d'opérations", () => {
  const months = getAvailableMonths(SEED_TRANSACTIONS, "2026-04");
  assert.equal(months[0].key, "2026-04");
  assert.equal(months[0].pill, "Ce mois-ci");
  assert.equal(months[1].key, "2026-03");
  assert.equal(months[1].label, "Mars 2026");

  const modified = applyOperationOverrides(SEED_TRANSACTIONS, {
    "avr-op-1": {
      name: "Biocoop",
      categoryKey: "loisirs",
      updatedAt: "2026-04-14T12:00:00.000Z",
    },
  });
  const editedTx = modified.find((t) => t.id === "avr-op-1");
  assert.equal(editedTx?.name, "Biocoop");
  assert.equal(editedTx?.categoryKey, "loisirs");
  assert.equal(editedTx?.type, "Loisirs");
});

test("États vides et enveloppes dynamiques : aucune erreur ni NaN sur données vides ou nouvelles enveloppes", () => {
  const emptyHome = computeHomeData({
    transactions: [],
    accounts: [],
    investmentsByMonth: {},
    settings: { ...DEFAULT_SETTINGS, bankConnected: false },
    selectedMonth: "2026-04",
    currentMonthKey: "2026-04",
    referenceDateIso: "2026-04-14",
  });

  assert.equal(emptyHome.patrimoineNet.value, 0);
  assert.equal(emptyHome.resteAVivre.value, 0);
  assert.equal(emptyHome.resteAVivre.remainingFixedCharges, 0);
  assert.equal(emptyHome.depense.value, 0);
  assert.equal(emptyHome.cashflowHeadline.net, 0);
  assert.equal(emptyHome.cashflowSeries["6m"].length, 0);
  assert.equal(emptyHome.tauxEpargne.sparkline.length, 0);
  assert.equal(emptyHome.resteAVivre.histogram.length, 0);
  assert.equal(emptyHome.abonnements.items.length, 0);
  assert.equal(emptyHome.dernieresOperations.length, 0);
  assert.equal(emptyHome.investissement.totalValue, 0);

  const emptyMeta = computeOperationsMeta({
    transactions: [],
    settings: DEFAULT_SETTINGS,
    selectedMonth: "2026-04",
    currentMonthKey: "2026-04",
    referenceDateIso: "2026-04-14",
  });
  assert.equal(emptyMeta.weeklyExpenses.length, 0);
  assert.equal(emptyMeta.dailySpendSeries.length, 0);
  assert.equal(emptyMeta.cashflowHistory.length, 0);

  const customInv = computeInvestmentsData({
    selectedMonth: "2026-04",
    settings: DEFAULT_SETTINGS,
    investmentsByMonth: {
      "2026-04": {
        positions: [
          {
            id: "pos-btc",
            name: "Bitcoin",
            ticker: "BTC",
            envelope: "ledger",
            envelopeLabel: "Ledger Vault",
            assetClass: "Crypto-actifs",
            value: 5000,
            invested: 3000,
            gainPct: 66.7,
            sparkline: [4500, 5000],
          },
          {
            id: "pos-cto",
            name: "Air Liquide",
            ticker: "AI",
            brandKey: "air-liquide",
            envelope: "cto-bourso",
            envelopeLabel: "CTO BoursoBank",
            assetClass: "Actions FR",
            value: 5000,
            invested: 4500,
            gainPct: 11.1,
            sparkline: [4800, 5000],
          },
        ],
        dcaInvested: 300,
        dcaHistory: [],
        latentGainHistory: [],
        perf30d: [],
        evolution: {
          "1m": { subtitle: "30j", deltaPct: 0, points: [] },
          "6m": { subtitle: "6m", deltaPct: 0, points: [] },
          "1a": { subtitle: "1a", deltaPct: 0, points: [] },
          max: { subtitle: "max", deltaPct: 0, points: [] },
        },
        homeRanges: {
          "5j": { points: [], labels: [] },
          "1m": { points: [], labels: [] },
          "1a": { points: [], labels: [] },
        },
        newsSets: [],
        updatedLabel: "Maintenant",
      },
    },
  });

  assert.equal(customInv.patrimoineInvesti.value, 10000);
  assert.equal(customInv.envelopes.length, 2);
  assert.equal(customInv.envelopes[0].sharePct + customInv.envelopes[1].sharePct, 100);
  assert.equal(customInv.envelopeOptions.length, 3);
  assert.equal(customInv.envelopeOptions[1].label, "Ledger Vault");
});

test("Portefeuille réel : computeHomeData et computeInvestmentsData reflètent fidèlement les ordres PEA/Trade Republic et les cotes marché", () => {
  const empty = computeInvestmentsData({
    selectedMonth: "2026-12",
    settings: DEFAULT_SETTINGS,
    realInvestments: createEmptyInvestmentsData(),
  });
  assert.equal(empty.patrimoineInvesti.value, 0);
  assert.equal(empty.positions.length, 0);

  const realInv: InvestmentsData = {
    orders: [
      {
        id: "ord_pea_1",
        symbol: "CW8.PA",
        name: "Amundi MSCI World UCITS ETF",
        envelope: "PEA",
        assetClass: "ETF",
        type: "buy",
        date: "2026-11-10",
        quantity: 10,
        unitPriceEur: 500,
        feesEur: 0,
      },
      {
        id: "ord_cto_1",
        symbol: "AAPL",
        name: "Apple Inc.",
        envelope: "CTO",
        assetClass: "Action",
        type: "buy",
        date: "2026-12-05",
        quantity: 2,
        unitPriceEur: 200,
        feesEur: 0,
      },
    ],
    pea: { openedAt: "2025-01-01", depositCap: 150000 },
  };

  const quotes = {
    "CW8.PA": {
      symbol: "CW8.PA",
      name: "Amundi MSCI World",
      priceEur: 550,
      previousCloseEur: 545,
      dayChangeEur: 5,
      dayChangePct: 0.9,
      nativePrice: 550,
      nativeCurrency: "EUR",
      fxRateToEur: 1,
      updatedAt: "2026-12-15T12:00:00Z",
    },
    AAPL: {
      symbol: "AAPL",
      name: "Apple Inc.",
      priceEur: 225,
      previousCloseEur: 220,
      dayChangeEur: 5,
      dayChangePct: 2.27,
      nativePrice: 240,
      nativeCurrency: "USD",
      fxRateToEur: 1.066,
      updatedAt: "2026-12-15T12:00:00Z",
    },
  };

  const invComputed = computeInvestmentsData({
    selectedMonth: "2026-12",
    settings: DEFAULT_SETTINGS,
    realInvestments: realInv,
    marketQuotes: quotes,
  });

  // 10 * 550 + 2 * 225 = 5950 € ; investi = 5000 + 400 = 5400 €
  assert.equal(invComputed.patrimoineInvesti.value, 5950);
  assert.equal(invComputed.capitalInvesti.value, 5400);
  assert.equal(invComputed.plusValueLatente.value, 550);
  assert.equal(invComputed.dca.invested, 400);
  assert.equal(invComputed.positions.length, 2);
  assert.ok(invComputed.envelopes.some((e) => e.label === "PEA BoursoBank"));
  assert.ok(invComputed.envelopes.some((e) => e.label === "Trade Republic"));

  const home = computeHomeData({
    transactions: [],
    accounts: [],
    realInvestments: realInv,
    marketQuotes: quotes,
    settings: DEFAULT_SETTINGS,
    selectedMonth: "2026-12",
    currentMonthKey: "2026-12",
    referenceDateIso: "2026-12-15",
  });
  assert.equal(home.patrimoineNet.value, 5950);
  assert.equal(home.investissement.totalValue, 5950);
});

test("Avoirs commerçants et crédits reclassés en dépense réduisent la catégorie et les dépenses nettes sans gonfler les revenus", () => {
  const txs: Transaction[] = [
    {
      id: "sal-1",
      name: "Salaire",
      type: "Revenus",
      categoryKey: "revenus",
      amount: 3000,
      date: "2026-12-01",
      month: "2026-12",
    },
    // Avoir placé AVANT l'achat (ordre décroissant) pour vérifier l'accumulation signée avant clamp
    {
      id: "avoir-zara",
      name: "Avoir Zara",
      rawLabel: "AVOIR 02/12/26 ZARA.COM",
      type: "Shopping",
      categoryKey: "shopping",
      amount: 51.9,
      date: "2026-12-10",
      month: "2026-12",
    },
    {
      id: "achat-zara",
      name: "Zara",
      type: "Shopping",
      categoryKey: "shopping",
      amount: -120,
      date: "2026-12-02",
      month: "2026-12",
    },
    {
      id: "courses-1",
      name: "Carrefour",
      type: "Courses",
      categoryKey: "courses",
      amount: -80,
      date: "2026-12-05",
      month: "2026-12",
    },
    // Crédit reclassé manuellement dans Transports
    {
      id: "remb-sncf",
      name: "SNCF Connect",
      type: "Autre",
      categoryKey: "autre",
      amount: 30,
      date: "2026-12-08",
      month: "2026-12",
    },
    {
      id: "billet-sncf",
      name: "SNCF Connect",
      type: "Transports",
      categoryKey: "transports",
      amount: -70,
      date: "2026-12-03",
      month: "2026-12",
    },
  ];

  const overridden = applyOperationOverrides(txs, {
    "remb-sncf": {
      name: "Remboursement SNCF",
      categoryKey: "transports",
      updatedAt: "2026-12-12T10:00:00.000Z",
    },
  });

  const home = computeHomeData({
    transactions: overridden,
    accounts: [],
    settings: DEFAULT_SETTINGS,
    selectedMonth: "2026-12",
    currentMonthKey: "2026-12",
    referenceDateIso: "2026-12-15",
  });

  // Revenus = uniquement 3000 € (ni +51,90 € ni +30 €)
  assert.equal(home.cashflowHeadline.revenus, 3000);
  // Dépenses nettes = (120 - 51.90) + 80 + (70 - 30) = 68.10 + 80 + 40 = 188.10 €
  assert.equal(home.depense.value, 188.1);
  assert.equal(home.cashflowHeadline.depenses, 188.1);
  assert.equal(home.cashflowHeadline.net, 2811.9);

  const shoppingSeg = home.depense.segments.find((s) => s.id === "shopping");
  const transportsSeg = home.depense.segments.find((s) => s.id === "transports");
  assert.equal(shoppingSeg?.spent, 68.1);
  assert.equal(transportsSeg?.spent, 40);
});

test("Mini-courbe Home Investissement : format de date homogène (dd/MM) quand tous les points sont sur le même mois", () => {
  const realInv: InvestmentsData = {
    orders: [
      {
        id: "ord_dec_1",
        symbol: "4GLD.DE",
        name: "Xetra-Gold",
        envelope: "Or & Matières",
        assetClass: "Or & Matières",
        type: "buy",
        date: "2026-12-08",
        quantity: 1,
        unitPriceEur: 100,
        feesEur: 0,
      },
    ],
    pea: { openedAt: null, depositCap: 150000 },
  };

  const histories = {
    "4GLD.DE": [
      { timestamp: Date.parse("2026-12-08T16:00:00Z"), date: "2026-12-08", closeEur: 100 },
      { timestamp: Date.parse("2026-12-09T16:00:00Z"), date: "2026-12-09", closeEur: 101 },
      { timestamp: Date.parse("2026-12-10T16:00:00Z"), date: "2026-12-10", closeEur: 102 },
      { timestamp: Date.parse("2026-12-11T16:00:00Z"), date: "2026-12-11", closeEur: 103 },
    ],
  };

  const home = computeHomeData({
    transactions: [],
    accounts: [],
    realInvestments: realInv,
    marketHistories: histories,
    settings: DEFAULT_SETTINGS,
    selectedMonth: "2026-12",
    currentMonthKey: "2026-12",
    referenceDateIso: "2026-12-15",
  });

  const labels1a = home.investissement.ranges["1a"].labels;
  assert.ok(labels1a.length >= 2);
  assert.equal(labels1a[0], "08/12");
  assert.ok(labels1a.every((lbl) => /^\d{2}\/\d{2}$/.test(lbl)));
});
