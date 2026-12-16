import test from "node:test";
import assert from "node:assert";
import {
  buildPortfolioHistorySeries,
  computePortfolioSummary,
  MarketHistoryPoint,
  MarketQuote,
} from "../src/lib/investmentCalculations";
import { searchCatalogAssets } from "../src/lib/marketCatalog";
import { mergeCloudAndLocalData, mergeInvestmentsData } from "../src/lib/cloudSync";
import {
  adaptSvgForDarkSurface,
  buildBrandLogoApiUrl,
  extractHostnameFromUrl,
} from "../src/lib/brandLogos";
import { InvestmentsData } from "../src/lib/types";

function approxEqual(actual: number, expected: number, tolerance = 0.01): void {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `Expected ${actual} to be within ${tolerance} of ${expected}`
  );
}

test("Investissements : PRU pondéré, DCA multi-tranches, frais et mode montant simple (100 € sur l'or)", () => {
  const data: InvestmentsData = {
    orders: [
      {
        id: "o1",
        symbol: "4GLD.DE",
        name: "Xetra-Gold Or Physique (1g EUR)",
        envelope: "Or & Matières",
        assetClass: "Or & Matières",
        type: "buy",
        date: "2026-01-10",
        quantity: 1,
        unitPriceEur: 100,
        feesEur: 0,
        inputMode: "amount",
      },
      {
        id: "o2",
        symbol: "4GLD.DE",
        name: "Xetra-Gold Or Physique (1g EUR)",
        envelope: "Or & Matières",
        assetClass: "Or & Matières",
        type: "buy",
        date: "2026-02-10",
        quantity: 1.6, // 200 € à 125 €/g
        unitPriceEur: 125,
        feesEur: 2,
        inputMode: "amount",
      },
    ],
    pea: { openedAt: null, depositCap: 150000 },
  };

  const quotes: Record<string, MarketQuote> = {
    "4GLD.DE": {
      symbol: "4GLD.DE",
      name: "Xetra-Gold Or Physique (1g EUR)",
      priceEur: 130,
      previousCloseEur: 128,
      dayChangeEur: 2,
      dayChangePct: (2 / 128) * 100,
      nativePrice: 130,
      nativeCurrency: "EUR",
      fxRateToEur: 1,
      updatedAt: "2026-03-01T12:00:00Z",
    },
  };

  const summary = computePortfolioSummary(data, quotes, new Date("2026-03-01T12:00:00Z"));
  assert.strictEqual(summary.positions.length, 1);

  const pos = summary.positions[0];
  approxEqual(pos.quantity, 2.6, 1e-6);
  approxEqual(pos.costBasisEur, 302, 0.001);
  approxEqual(pos.pruEur, 302 / 2.6, 0.001);
  approxEqual(pos.currentValueEur, 338, 0.001);
  approxEqual(pos.unrealizedPnlEur, 36, 0.001);
  approxEqual(pos.dayChangeEur, 5.2, 0.001);
  // L'or ne doit pas consommer le plafond PEA
  assert.strictEqual(summary.pea.depositsEur, 0);
});

test("Investissements : Vente partielle (PRU conservé, plus-value réalisée), dividendes et solde complet", () => {
  const data: InvestmentsData = {
    orders: [
      {
        id: "b1",
        symbol: "AI.PA",
        name: "Air Liquide",
        envelope: "PEA",
        assetClass: "Action",
        type: "buy",
        date: "2025-01-05",
        quantity: 10,
        unitPriceEur: 50,
        feesEur: 0,
      },
      {
        id: "s1",
        symbol: "AI.PA",
        name: "Air Liquide",
        envelope: "PEA",
        assetClass: "Action",
        type: "sell",
        date: "2025-06-15",
        quantity: 4,
        unitPriceEur: 70,
        feesEur: 1,
      },
      {
        id: "d1",
        symbol: "AI.PA",
        name: "Air Liquide",
        envelope: "PEA",
        assetClass: "Action",
        type: "dividend",
        date: "2025-07-01",
        quantity: 1,
        unitPriceEur: 12.5,
        feesEur: 0,
      },
      // Position totalement clôturée sur CTO
      {
        id: "b2",
        symbol: "AAPL",
        name: "Apple Inc.",
        envelope: "CTO",
        assetClass: "Action",
        type: "buy",
        date: "2025-01-10",
        quantity: 2,
        unitPriceEur: 150,
        feesEur: 0,
      },
      {
        id: "s2",
        symbol: "AAPL",
        name: "Apple Inc.",
        envelope: "CTO",
        assetClass: "Action",
        type: "sell",
        date: "2025-02-10",
        quantity: 2,
        unitPriceEur: 175,
        feesEur: 0,
      },
    ],
    pea: { openedAt: "2022-03-01", depositCap: 150000 },
  };

  const quotes: Record<string, MarketQuote> = {
    "AI.PA": {
      symbol: "AI.PA",
      name: "Air Liquide",
      priceEur: 60,
      previousCloseEur: 59,
      dayChangeEur: 1,
      dayChangePct: (1 / 59) * 100,
      nativePrice: 60,
      nativeCurrency: "EUR",
      fxRateToEur: 1,
      updatedAt: "2026-03-01T12:00:00Z",
    },
  };

  const summary = computePortfolioSummary(data, quotes, new Date("2026-03-01T12:00:00Z"));
  assert.strictEqual(summary.positions.length, 1);
  assert.strictEqual(summary.closedPositions.length, 1);

  const aiPos = summary.positions[0];
  approxEqual(aiPos.quantity, 6);
  approxEqual(aiPos.pruEur, 50);
  approxEqual(aiPos.costBasisEur, 300);
  approxEqual(aiPos.currentValueEur, 360);
  approxEqual(aiPos.unrealizedPnlEur, 60);
  // 4 * 70 - 1 - 4 * 50 = 279 - 200 = +79 €
  approxEqual(aiPos.realizedPnlEur, 79);
  approxEqual(aiPos.dividendsEur, 12.5);
  approxEqual(aiPos.totalPnlEur, 60 + 79 + 12.5);

  // Total portefeuille inclut la position AAPL soldée (+50 €)
  approxEqual(summary.totalRealizedPnlEur, 79 + 50);
  approxEqual(summary.totalDividendsEur, 12.5);
  approxEqual(summary.totalPnlEur, 60 + 129 + 12.5);
});

test("Investissements : Suivi fiscal PEA (seuil 5 ans, année bissextile et plafond 150k €)", () => {
  const matureData: InvestmentsData = {
    orders: [
      {
        id: "p1",
        symbol: "WPEA.PA",
        name: "iShares MSCI World Swap PEA ETF",
        envelope: "PEA",
        assetClass: "ETF",
        type: "buy",
        date: "2021-01-15",
        quantity: 1000,
        unitPriceEur: 5,
        feesEur: 5,
      },
    ],
    pea: { openedAt: "2020-05-10", depositCap: 150000 },
  };

  const matureSummary = computePortfolioSummary(
    matureData,
    {},
    new Date("2026-06-01T12:00:00Z")
  );
  assert.strictEqual(matureSummary.pea.isTaxExempt, true);
  assert.strictEqual(matureSummary.pea.daysUntilTaxExempt, 0);
  assert.strictEqual(matureSummary.pea.fiveYearMaturityDate, "2025-05-10");
  approxEqual(matureSummary.pea.depositsEur, 5005);
  approxEqual(matureSummary.pea.remainingCapEur, 144995);

  // Cas bissextile : ouverture le 29/02/2024 -> maturité 28/02/2029
  const leapData: InvestmentsData = {
    orders: [],
    pea: { openedAt: "2024-02-29", depositCap: 150000 },
  };
  const leapSummary = computePortfolioSummary(
    leapData,
    {},
    new Date("2026-02-28T12:00:00Z")
  );
  assert.strictEqual(leapSummary.pea.fiveYearMaturityDate, "2029-02-28");
  assert.strictEqual(leapSummary.pea.isTaxExempt, false);
  assert.ok((leapSummary.pea.daysUntilTaxExempt || 0) > 1000);
});

test("Investissements : Série historique multi-marchés forward-fill et benchmark Livret A / ETF", () => {
  const orders: InvestmentsData["orders"] = [
    {
      id: "e1",
      symbol: "CW8.PA",
      name: "Amundi MSCI World",
      envelope: "PEA",
      assetClass: "ETF",
      type: "buy",
      date: "2026-02-01",
      quantity: 2,
      unitPriceEur: 500,
      feesEur: 0,
    },
    {
      id: "u1",
      symbol: "AAPL",
      name: "Apple Inc.",
      envelope: "CTO",
      assetClass: "Action",
      type: "buy",
      date: "2026-02-01",
      quantity: 5,
      unitPriceEur: 200,
      feesEur: 0,
    },
  ];

  // CW8 n'a pas de cotation le 2026-02-02 tandis qu'AAPL en a une ;
  // AAPL n'a pas de cotation le 2026-02-03 tandis que CW8 en a une.
  const historiesBySymbol: Record<string, MarketHistoryPoint[]> = {
    "CW8.PA": [
      { timestamp: Date.parse("2026-02-01T16:00:00Z"), date: "2026-02-01", closeEur: 500 },
      { timestamp: Date.parse("2026-02-03T16:00:00Z"), date: "2026-02-03", closeEur: 520 },
    ],
    AAPL: [
      { timestamp: Date.parse("2026-02-01T21:00:00Z"), date: "2026-02-01", closeEur: 200 },
      { timestamp: Date.parse("2026-02-02T21:00:00Z"), date: "2026-02-02", closeEur: 210 },
    ],
  };

  const quotes: Record<string, MarketQuote> = {
    "CW8.PA": {
      symbol: "CW8.PA",
      name: "Amundi MSCI World",
      priceEur: 525,
      previousCloseEur: 520,
      dayChangeEur: 5,
      dayChangePct: 0.96,
      nativePrice: 525,
      nativeCurrency: "EUR",
      fxRateToEur: 1,
      updatedAt: "2026-02-04T12:00:00Z",
    },
    AAPL: {
      symbol: "AAPL",
      name: "Apple Inc.",
      priceEur: 215,
      previousCloseEur: 210,
      dayChangeEur: 5,
      dayChangePct: 2.38,
      nativePrice: 230,
      nativeCurrency: "USD",
      fxRateToEur: 1.07,
      updatedAt: "2026-02-04T12:00:00Z",
    },
  };

  const series = buildPortfolioHistorySeries({
    orders,
    historiesBySymbol,
    quotes,
    range: "1mo",
    benchmarkId: "LIVRET_A",
    nowMs: Date.parse("2026-02-04T12:00:00Z"),
  });

  assert.strictEqual(series.length, 4);
  // Jour 1 : 2*500 + 5*200 = 2000
  approxEqual(series[0].valueEur, 2000);
  // Jour 2 : CW8 forward-filled à 500 -> 2*500 + 5*210 = 2050 (aucun creux à 1050!)
  approxEqual(series[1].valueEur, 2050);
  // Jour 3 : AAPL forward-filled à 210 -> 2*520 + 5*210 = 2090
  approxEqual(series[2].valueEur, 2090);
  // Jour 4 (aujourd'hui) : cours live -> 2*525 + 5*215 = 2125
  approxEqual(series[3].valueEur, 2125);
  // Benchmark Livret A légèrement > capital initial (2000 € sur 3 jours)
  assert.ok((series[3].benchmarkEur || 0) > 2000);

  // Test fallback intraday 1d lorsque marché fermé (historique vide)
  const closedIntraday = buildPortfolioHistorySeries({
    orders,
    historiesBySymbol: {},
    quotes,
    range: "1d",
    nowMs: Date.parse("2026-02-04T12:00:00Z"),
  });
  assert.strictEqual(closedIntraday.length, 2);
  approxEqual(closedIntraday[0].valueEur, 2 * 520 + 5 * 210);
  approxEqual(closedIntraday[1].valueEur, 2 * 525 + 5 * 215);
});

test("Catalogue français : recherche par mots-clés (or, MSCI World PEA) et ISIN", () => {
  const goldHits = searchCatalogAssets("or");
  assert.ok(goldHits.some((a) => a.symbol === "4GLD.DE"));

  const msciWorldPea = searchCatalogAssets("msci world pea");
  assert.ok(msciWorldPea.some((a) => a.symbol === "WPEA.PA"));
  assert.ok(msciWorldPea.some((a) => a.symbol === "DCAM.PA"));

  const isinHit = searchCatalogAssets("FR0011871128");
  assert.strictEqual(isinHit[0]?.symbol, "PSP5.PA");
});

test("Cloud Sync : fusion sans perte des investissements, suppressions et date PEA explicite", () => {
  const cloudInv: InvestmentsData = {
    orders: [
      {
        id: "ord-cloud-1",
        symbol: "CW8.PA",
        name: "CW8",
        envelope: "PEA",
        assetClass: "ETF",
        type: "buy",
        date: "2026-01-01",
        quantity: 2,
        unitPriceEur: 500,
        feesEur: 0,
        updatedAt: "2026-01-01T10:00:00Z",
      },
      {
        id: "ord-to-delete",
        symbol: "4GLD.DE",
        name: "Gold",
        envelope: "Or & Matières",
        assetClass: "Or & Matières",
        type: "buy",
        date: "2026-01-02",
        quantity: 1,
        unitPriceEur: 100,
        feesEur: 0,
        updatedAt: "2026-01-02T10:00:00Z",
      },
    ],
    pea: { openedAt: "2022-01-01", depositCap: 150000 },
  };

  const localInv: InvestmentsData = {
    orders: [
      {
        id: "ord-local-new",
        symbol: "4GLD.DE",
        name: "Xetra-Gold",
        envelope: "Or & Matières",
        assetClass: "Or & Matières",
        type: "buy",
        date: "2026-02-01",
        quantity: 1,
        unitPriceEur: 105,
        feesEur: 0,
        updatedAt: "2026-02-01T10:00:00Z",
      },
    ],
    pea: { openedAt: null, depositCap: 150000 }, // Effacement explicite localement
    deletedOrderIds: ["ord-to-delete"],
  };

  const mergedDirect = mergeInvestmentsData(localInv, cloudInv);
  assert.strictEqual(mergedDirect.orders.length, 2);
  assert.ok(mergedDirect.orders.some((o) => o.id === "ord-cloud-1"));
  assert.ok(mergedDirect.orders.some((o) => o.id === "ord-local-new"));
  assert.ok(!mergedDirect.orders.some((o) => o.id === "ord-to-delete"));
  assert.strictEqual(mergedDirect.pea.openedAt, null);

  const mergedPayload = mergeCloudAndLocalData(
    { investments: localInv },
    { investments: cloudInv }
  );
  assert.strictEqual(mergedPayload.investments?.orders.length, 2);
});

test("Investissements : normalisation rétroactive de l'ancienne classe Or & Métaux vers Or & Matières", () => {
  const legacyCloud: InvestmentsData = {
    orders: [
      {
        id: "ord-legacy-gold",
        symbol: "4GLD.DE",
        name: "Xetra-Gold",
        envelope: "Or & Matières",
        assetClass: "Or & Métaux" as unknown as InvestmentsData["orders"][number]["assetClass"],
        type: "buy",
        date: "2026-12-08",
        quantity: 1,
        unitPriceEur: 100,
        feesEur: 0,
      },
    ],
    pea: { openedAt: null, depositCap: 150000 },
  };
  const merged = mergeInvestmentsData(undefined, legacyCloud);
  assert.strictEqual(merged.orders[0]?.assetClass, "Or & Matières");
});

test("Logos marques : adaptation dark mode SVG, extraction de domaine et construction d'URL /api/logos", () => {
  const darkAdapted = adaptSvgForDarkSurface('<svg viewBox="0 0 24 24"><path d="M0 0" fill="#000000"/></svg>');
  assert.ok(darkAdapted.includes('fill="#f5f5f5"'));

  const implicitFill = adaptSvgForDarkSurface('<svg viewBox="0 0 24 24"><path d="M0 0"/></svg>');
  assert.ok(implicitFill.includes('fill="#f5f5f5"'));

  assert.strictEqual(extractHostnameFromUrl("https://www.lesechos.fr/finance"), "lesechos.fr");
  assert.strictEqual(extractHostnameFromUrl("https://news.google.com/rss/articles/123"), null);

  const url = buildBrandLogoApiUrl({
    kind: "position",
    symbol: "4GLD.DE",
    ticker: "4GLD",
    name: "Xetra-Gold",
  });
  assert.ok(url.startsWith("/api/logos?kind=position"));
  assert.ok(url.includes("symbol=4GLD.DE"));
});
