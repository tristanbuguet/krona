import { test } from "node:test";
import assert from "node:assert/strict";
import { buildReviewInbox, classificationScope } from "../src/lib/reviewInbox";
import { DEFAULT_SETTINGS } from "../src/lib/settings";
import { CATEGORIES, type CategoryKey } from "../src/lib/categories";
import type { Transaction } from "../src/lib/types";

const RULES = DEFAULT_SETTINGS.exclusionRules;

function tx(id: string, name: string, amount: number, categoryKey: CategoryKey, date: string): Transaction {
  return { id, name, amount, categoryKey, type: CATEGORIES[categoryKey].label, date, month: date.slice(0, 7) };
}

const transactions: Transaction[] = [
  tx("a", "PAIEMENT INCONNU", -42, "autre", "2026-12-12"),
  tx("b", "CREDIT DIVERS", 30, "autre", "2026-12-10"),
  tx("c", "Carrefour Market", -60, "courses", "2026-12-09"),
  tx("d", "Virement vers Livret A", -300, "autre", "2026-12-08"),
  tx("e", "TRUC BIZARRE", -15, "autre", "2026-10-03"),
  tx("f", "VIEUX TRUC", -9, "autre", "2026-09-28"),
];

test("à classer : dépenses en Autre et crédits non qualifiés, sans virements internes", () => {
  const items = buildReviewInbox(transactions, RULES, "2026-12", "2026-12-19");
  assert.deepEqual(
    items.map((i) => [i.operation.id, i.reason]),
    [
      ["a", "expense-other"],
      ["b", "credit"],
      ["e", "expense-other"],
    ]
  );
});

test("à classer : seulement les 3 derniers mois", () => {
  const items = buildReviewInbox(transactions, RULES, "2026-12", "2026-12-19");
  assert.equal(items.some((i) => i.operation.id === "f"), false);
  assert.equal(buildReviewInbox(transactions, RULES, "2026-12", "2026-12-19", 4).some((i) => i.operation.id === "f"), true);
});

test("portée du classement : identique dans la fenêtre d'édition et la liste à classer", () => {
  // Crédit à classer rangé en dépense (remboursement d'un proche) : cette opération seulement.
  assert.equal(classificationScope({ needsReview: true }, "restaurants"), "single");
  // Crédit à classer rangé en revenu (employeur) : propagé au marchand et appris.
  assert.equal(classificationScope({ needsReview: true }, "revenus"), "merchant");
  // Dépense en « Autre » : propagée au marchand.
  assert.equal(classificationScope({ needsReview: false }, "courses"), "merchant");
});
