import test from "node:test";
import assert from "node:assert/strict";
import { computeRemainingFixedCharges } from "../src/lib/financialEngine";
import { areLikelyDriftedCreditDuplicates } from "../src/lib/bankDeduplication";
import { categorizeLocally, isOutgoingPeerTransfer } from "../src/lib/categorization";
import { isInternalTransferTransaction, type Transaction } from "../src/lib/types";
import { DEFAULT_SETTINGS, getEffectiveExclusionRules, sanitizeSettings } from "../src/lib/settings";
import { buildOwnerNameVariants, matchesOwnerName } from "../src/lib/ownerNames";
import { normalizeUserFinancialPayload } from "../src/lib/cloudSync";

function debit(id: string, name: string, amount: number, date = "2026-12-05"): Transaction {
  return { id, name, rawLabel: name, type: "Autre", amount, date, month: date.slice(0, 7) } as Transaction;
}

// --- P2-1 : charges fixes déjà payées ---

test("Charges fixes : un mot-clé seul ne suffit plus, le montant doit correspondre", () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    fixedCharges: [
      { id: "1", label: "Loyer", amount: 900 },
      { id: "2", label: "Box Free", amount: 30 },
      { id: "3", label: "Assurance habitation", amount: 15 },
    ],
  };

  // Aucune de ces opérations ne paie réellement une charge.
  const txs = [
    debit("a", "AGENCE DE VOYAGE", -900), // « agence » n'est plus un synonyme de loyer
    debit("b", "CB FREE NOW TAXI", -12), // bon mot, mauvais montant
    debit("c", "CB ORANGINA BAR", -30), // sous-chaîne, pas un mot
    debit("d", "PRLV AXA ASSURANCE AUTO", -85), // assurance, montant très différent
  ];
  assert.equal(computeRemainingFixedCharges(txs, settings, true, []), 945);

  const paid = [
    debit("e", "PRLV LOYER DECEMBRE", -900),
    debit("f", "PRLV FREE TELECOM", -31.99), // facture qui varie légèrement
    debit("g", "PRLV ASSURANCE HABITATION", -15),
  ];
  assert.equal(computeRemainingFixedCharges(paid, settings, true, []), 0);
});

test("Charges fixes : un même débit ne solde qu'une seule charge", () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    fixedCharges: [
      { id: "1", label: "Assurance auto", amount: 40 },
      { id: "2", label: "Assurance habitation", amount: 40 },
    ],
  };
  const txs = [debit("a", "PRLV ASSURANCE", -40)];
  assert.equal(computeRemainingFixedCharges(txs, settings, true, []), 40);
});

// --- P2-2 : déduplication des crédits ---

function credit(id: string, name: string, extra: Partial<Transaction> = {}): Transaction {
  return {
    id,
    name,
    rawLabel: name,
    type: "Autre",
    amount: 20,
    date: "2026-12-10",
    month: "2026-12",
    source: "bank",
    ...extra,
  } as Transaction;
}

test("Déduplication : deux remboursements Lydia de deux amis restent distincts", () => {
  const a = credit("a", "LYDIA JULIE MARTIN", { importBatchId: "lot-1" });
  const b = credit("b", "LYDIA PAUL DURAND", { importBatchId: "lot-2", date: "2026-12-11" });
  assert.equal(areLikelyDriftedCreditDuplicates(a, b), false);

  const c = credit("c", "VIR INST LYDIA", { counterpartyName: "Julie Martin", importBatchId: "lot-1" });
  const d = credit("d", "VIR INST LYDIA", { counterpartyName: "Paul Durand", importBatchId: "lot-2" });
  assert.equal(areLikelyDriftedCreditDuplicates(c, d), false);
});

test("Déduplication : la même opération qui a dérivé entre deux synchros est toujours fusionnée", () => {
  const a = credit("a", "LYDIA JULIE MARTIN", { importBatchId: "lot-1" });
  const b = credit("b", "LYDIA JULIE MARTIN REMB", { importBatchId: "lot-2", date: "2026-12-11" });
  assert.equal(areLikelyDriftedCreditDuplicates(a, b), true);
});

// --- P2-3 : nouvelles catégories ---

test("Catégories : impôts, frais bancaires et retraits", () => {
  const cases: Array<[string, number, string]> = [
    ["PRLV DGFIP IMPOT SUR LE REVENU", -320, "impots"],
    ["PRLV TAXE FONCIERE", -850, "impots"],
    ["PRLV URSSAF", -410, "impots"],
    ["ANTAI AMENDE", -135, "impots"],
    ["COTISATION CARTE VISA PREMIER", -12, "frais_bancaires"],
    ["COMMISSION D'INTERVENTION", -8, "frais_bancaires"],
    ["FRAIS PAIEMENT HORS ZONE EURO", -2.5, "frais_bancaires"],
    ["REGULARISATION FRAIS BANCAIRES", 8, "frais_bancaires"],
    ["RETRAIT DAB PARIS 11", -60, "retraits"],
    ["RET DAB 12/12 BNP", -40, "retraits"],
    // Inchangés : un remboursement d'impôts reste un revenu exceptionnel.
    ["VIR DGFIP REMBOURSEMENT IMPOT", 230, "revenus_exceptionnels"],
  ];
  for (const [label, amount, expected] of cases) {
    assert.equal(categorizeLocally({ label, amount }).categoryKey, expected, label);
  }
  assert.equal(categorizeLocally({ label: "DISTRIBUTEUR", amount: -50, mcc: "6011" }).categoryKey, "retraits");
});

// --- P2 données personnelles : « Mes noms » ---

test("Mes noms : variantes dans les deux ordres, prénom seul ignoré", () => {
  assert.deepEqual(buildOwnerNameVariants(["Camille Titulaire"]).sort(), [
    "camille titulaire",
    "titulaire camille",
  ]);
  assert.deepEqual(buildOwnerNameVariants(["Camille"]), []);
  assert.equal(matchesOwnerName("VIR SEPA TITULAIRE CAMILLE", ["Camille Titulaire"]), true);
  assert.equal(matchesOwnerName("VIR SEPA CAMILLE TITULAIREX", ["Camille Titulaire"]), false);
  assert.deepEqual(sanitizeSettings({ ownerNames: [" Camille  Titulaire ", 3] }).ownerNames, [
    "Camille Titulaire",
  ]);
});

test("Mes noms : un virement à son nom est interne, sinon c'est un proche", () => {
  const owner = ["Camille Titulaire"];
  const label = "VIR SEPA CAMILLE TITULAIRE";

  const withName = categorizeLocally({ label, amount: -200, ownerNames: owner });
  assert.equal(withName.isInternalTransfer, true);
  assert.equal(isOutgoingPeerTransfer({ label, amount: -200, ownerNames: owner }), false);

  const withoutName = categorizeLocally({ label, amount: -200 });
  assert.equal(withoutName.isInternalTransfer, false);
  assert.equal(withoutName.categoryKey, "remboursements");

  const rules = getEffectiveExclusionRules({ exclusionRules: [], ownerNames: owner });
  assert.equal(isInternalTransferTransaction({ name: label, amount: -200 }, rules), true);
  assert.equal(isInternalTransferTransaction({ name: "VIR SEPA CLAIRE MARTIN", amount: -20 }, rules), false);
});

test("Mes noms : sans nom renseigné, un virement déjà neutralisé n'est pas reclassé en dépense", () => {
  const payload = normalizeUserFinancialPayload({
    transactions: [
      {
        id: "self",
        name: "Camille Titulaire",
        rawLabel: "VIR SEPA CAMILLE TITULAIRE",
        type: "Autre",
        categoryKey: "autre",
        amount: -150,
        date: "2026-12-08",
        month: "2026-12",
        isInternalTransfer: true,
        excludeFromSpending: true,
        excludeFromIncome: true,
      } as Transaction,
    ],
  });
  const self = payload.transactions.find((t) => t.id === "self");
  assert.equal(self?.isInternalTransfer, true);
  assert.equal(self?.excludeFromSpending, true);
});

// --- P2-4 : migration de l'ancienne taxonomie ---

test("Taxonomie : anciens libellés migrés vers le libellé officiel et categoryKey", () => {
  const payload = normalizeUserFinancialPayload({
    transactions: [
      { id: "1", name: "McDo", type: "Restos & Fast-Food", amount: -12, date: "2026-12-01", month: "2026-12" },
      { id: "2", name: "Club", type: "Sorties & Soirées", amount: -30, date: "2026-12-01", month: "2026-12" },
      { id: "3", name: "Employeur", type: "Revenus & Aides", amount: 2000, date: "2026-12-01", month: "2026-12" },
      { id: "4", name: "Carrefour", type: "Courses", categoryKey: "courses", amount: -40, date: "2026-12-01", month: "2026-12" },
    ] as Transaction[],
  });
  const byId = new Map(payload.transactions.map((t) => [t.id, t]));
  assert.deepEqual([byId.get("1")?.type, byId.get("1")?.categoryKey], ["Restaurants & Sorties", "restaurants"]);
  assert.deepEqual([byId.get("2")?.type, byId.get("2")?.categoryKey], ["Loisirs", "loisirs"]);
  assert.deepEqual([byId.get("3")?.type, byId.get("3")?.categoryKey], ["Revenus", "revenus"]);
  assert.deepEqual([byId.get("4")?.type, byId.get("4")?.categoryKey], ["Courses", "courses"]);
});

// --- Variations lisibles et performance hors versements ---

test("Variations : pourcentage lisible, sinon écart en euros", async () => {
  const { formatSignedDeltaPercent } = await import("../src/lib/financialEngine");
  assert.equal(formatSignedDeltaPercent(110, 100), "+10,0 %");
  assert.equal(formatSignedDeltaPercent(80, 100), "-20,0 %");
  assert.equal(formatSignedDeltaPercent(0, 0), "0,0 %");
  // Base quasi nulle : +1 199,7 % devient un écart en euros.
  assert.match(formatSignedDeltaPercent(567, 43.6), /^\+523\s€$/);
  // Changement de signe : un pourcentage n'a pas de sens.
  assert.match(formatSignedDeltaPercent(-50, 200), /^-250\s€$/);
  assert.match(formatSignedDeltaPercent(300, 0), /^\+300\s€$/);
});

test("Investissements : un versement n'est pas compté comme performance", async () => {
  const { computePeriodReturn } = await import("../src/lib/financialEngine");
  // 100 € investis, puis 300 € versés ; la valeur passe de 100 € à 370 € : perte de 30 €.
  const raw = [
    { valueEur: 100, investedEur: 100, pnlEur: 0 },
    { valueEur: 370, investedEur: 400, pnlEur: -30 },
  ];
  const res = computePeriodReturn(raw);
  assert.equal(res.amount, -30);
  assert.equal(res.pct, -7.5);
});

test("Proches : une ancienne opération « Proches · Exclu » redevient une dépense", () => {
  const payload = normalizeUserFinancialPayload({
    transactions: [
      {
        id: "peer",
        name: "Claire Martin",
        rawLabel: "VIR INST CLAIRE MARTIN",
        type: "Proches",
        categoryKey: "remboursements",
        amount: -20,
        date: "2026-12-14",
        month: "2026-12",
        isInternalTransfer: true,
        excludeFromSpending: true,
        excludeFromIncome: true,
      } as Transaction,
    ],
  });
  const peer = payload.transactions.find((t) => t.id === "peer");
  assert.equal(peer?.categoryKey, "remboursements");
  assert.equal(peer?.isInternalTransfer, false);
  assert.equal(peer?.excludeFromSpending, false);
});

test("Mes noms : « Virement de <titulaire> » sur un débit vers un proche n'est pas interne", () => {
  const owner = ["Camille Titulaire"];
  const label = "VIR INST CLAIRE MARTIN Virement de CAMILLE TITULAIRE";
  const rules = getEffectiveExclusionRules({ exclusionRules: [], ownerNames: owner });

  assert.equal(isOutgoingPeerTransfer({ label, amount: -12, ownerNames: owner }), true);
  const cat = categorizeLocally({ label, amount: -12, ownerNames: owner });
  assert.equal(cat.isInternalTransfer, false);
  assert.equal(cat.categoryKey, "remboursements");
  assert.equal(isInternalTransferTransaction({ name: "Claire Martin", rawLabel: label, amount: -12 }, rules), false);

  // Un crédit « Virement de <titulaire> » vient bien d'un de ses comptes.
  assert.equal(
    isInternalTransferTransaction({ name: "VIR DE CAMILLE TITULAIRE", amount: 200 }, rules),
    true
  );

  // Ancienne donnée stockée exclue : reclassée en Proches avec « Mes noms ».
  const payload = normalizeUserFinancialPayload({
    kronaSettings: { ...DEFAULT_SETTINGS, ownerNames: owner },
    transactions: [
      {
        id: "old",
        name: "Claire Martin",
        rawLabel: label,
        type: "Épargne & Trésorerie",
        amount: -10,
        date: "2026-09-07",
        month: "2026-09",
        isInternalTransfer: true,
        excludeFromSpending: true,
        excludeFromIncome: true,
      } as Transaction,
    ],
  });
  const old = payload.transactions.find((t) => t.id === "old");
  assert.equal(old?.categoryKey, "remboursements");
  assert.equal(old?.isInternalTransfer, false);
});
