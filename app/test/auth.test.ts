import test from "node:test";
import assert from "node:assert/strict";
import {
  constantTimeEqual,
  createSessionToken,
  sanitizeNextPath,
  verifySessionToken,
  SESSION_MAX_AGE_SECONDS,
} from "../src/lib/auth";

const SECRET = "secret-de-test-suffisamment-long-0123456789";

test("Session : un jeton signé est valide un an, puis expire", async () => {
  const now = Date.UTC(2026, 11, 16);
  const token = await createSessionToken(SECRET, now);
  assert.equal(await verifySessionToken(token, SECRET, now), true);
  assert.equal(await verifySessionToken(token, SECRET, now + (SESSION_MAX_AGE_SECONDS - 60) * 1000), true);
  assert.equal(await verifySessionToken(token, SECRET, now + (SESSION_MAX_AGE_SECONDS + 60) * 1000), false);
});

test("Session : signature falsifiée, autre secret ou jeton vide refusés", async () => {
  const token = await createSessionToken(SECRET);
  const [v, exp, sig] = token.split(".");
  assert.equal(await verifySessionToken(`${v}.${Number(exp) + 1000}.${sig}`, SECRET), false);
  assert.equal(await verifySessionToken(token, "un-autre-secret-tout-aussi-long-987654321"), false);
  assert.equal(await verifySessionToken("", SECRET), false);
  assert.equal(await verifySessionToken(undefined, SECRET), false);
});

test("Connexion : comparaison du mot de passe et chemin de retour interne", () => {
  assert.equal(constantTimeEqual("abc", "abc"), true);
  assert.equal(constantTimeEqual("abc", "abd"), false);
  assert.equal(constantTimeEqual("abc", "abcd"), false);
  assert.equal(sanitizeNextPath("/operations?x=1"), "/operations?x=1");
  assert.equal(sanitizeNextPath("//evil.example"), "/");
  assert.equal(sanitizeNextPath("https://evil.example"), "/");
  assert.equal(sanitizeNextPath("/login"), "/");
  assert.equal(sanitizeNextPath(null), "/");
});
