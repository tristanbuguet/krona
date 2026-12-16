import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { computeInvestmentsData } from "../src/lib/financialEngine";
import { DEFAULT_SETTINGS } from "../src/lib/settings";
import { getLocalStoreDir } from "../src/lib/localStore";
import { createEmptyInvestmentsData, isDcaContribution, type InvestmentOrder } from "../src/lib/types";

function buy(id: string, date: string, amount: number, kind?: InvestmentOrder["kind"]): InvestmentOrder {
  return {
    id,
    symbol: "WPEA.PA",
    name: "iShares MSCI World Swap PEA",
    envelope: "PEA",
    assetClass: "ETF",
    type: "buy",
    date,
    quantity: amount / 5,
    unitPriceEur: 5,
    feesEur: 0,
    ...(kind ? { kind } : {}),
  };
}

test("DCA : un achat marqué suit son type, un ancien ordre suit la règle des 2× l'objectif", () => {
  assert.equal(isDcaContribution(buy("a", "2026-12-01", 7785), 100), false);
  assert.equal(isDcaContribution(buy("b", "2026-12-01", 100), 100), true);
  assert.equal(isDcaContribution(buy("c", "2026-12-01", 150), 100), true);
  assert.equal(isDcaContribution(buy("d", "2026-12-01", 7785, "dca"), 100), true);
  assert.equal(isDcaContribution(buy("e", "2026-12-01", 50, "ponctuel"), 100), false);
  // Sans objectif mensuel : tout achat non marqué compte.
  assert.equal(isDcaContribution(buy("f", "2026-12-01", 7785), 0), true);
  assert.equal(isDcaContribution({ ...buy("g", "2026-12-01", 100), type: "sell" }, 100), false);
});

test("DCA : l'apport initial n'est plus compté comme versement du mois", () => {
  const realInvestments = {
    ...createEmptyInvestmentsData(),
    orders: [buy("init", "2026-12-02", 7785), buy("dca", "2026-12-10", 100)],
  };
  const computed = computeInvestmentsData({
    realInvestments,
    selectedMonth: "2026-12",
    settings: { ...DEFAULT_SETTINGS, monthlyDcaGoal: 100 },
  });
  assert.equal(computed.dca.invested, 100);
  assert.equal(computed.dca.oneOffInvested, 7785);
  const dec = computed.dca.history[computed.dca.history.length - 1];
  assert.equal(dec.invested, 100);
  assert.equal(dec.oneOff, 7785);
});

test("Store local : sous node --test, jamais le dossier .krona-cloud du projet", () => {
  const dir = getLocalStoreDir();
  assert.notEqual(path.resolve(dir), path.resolve(process.cwd(), ".krona-cloud"));
  const previous = process.env.KRONA_DATA_DIR;
  process.env.KRONA_DATA_DIR = "/tmp/krona-explicit";
  try {
    assert.equal(getLocalStoreDir(), path.resolve("/tmp/krona-explicit"));
  } finally {
    if (previous === undefined) delete process.env.KRONA_DATA_DIR;
    else process.env.KRONA_DATA_DIR = previous;
  }
});
