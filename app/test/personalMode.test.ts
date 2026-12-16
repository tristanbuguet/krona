import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { GET as handleSyncGet, POST as handleSyncPost } from "../src/app/api/sync/route";

test("Mode personnel dédié : aucun résidu Google OAuth dans l'application active", async () => {
  const srcDir = path.join(process.cwd(), "src");

  assert.equal(
    fs.existsSync(path.join(srcDir, "app", "api", "auth", "google", "route.ts")),
    false
  );

  const checkedFiles = [
    path.join(srcDir, "components", "FinanceProvider.tsx"),
    path.join(srcDir, "components", "finance", "useBankActions.ts"),
    path.join(srcDir, "components", "SettingsProvider.tsx"),
    path.join(srcDir, "components", "wireframe", "TopNavbar.tsx"),
    path.join(srcDir, "components", "SettingsModal.tsx"),
    path.join(srcDir, "app", "api", "sync", "route.ts"),
    path.join(srcDir, "app", "api", "bank", "callback", "route.ts"),
  ];

  const forbiddenPatterns = [
    /accounts\.google\.com\/gsi/,
    /\/api\/auth\/google/,
    /\bsignInWithGoogle\b/,
    /NEXT_PUBLIC_GOOGLE_CLIENT_ID/,
    /\bGoogleGLogo\b/,
    /getItem\(["']krona_google_user_v1["']\)/,
    /setItem\(["']krona_google_user_v1["']/,
  ];

  for (const filePath of checkedFiles) {
    const content = fs.readFileSync(filePath, "utf-8");
    for (const pattern of forbiddenPatterns) {
      assert.equal(
        pattern.test(content),
        false,
        `Motif Google OAuth interdit (${pattern}) trouvé dans ${path.relative(process.cwd(), filePath)}`
      );
    }
  }

  const financeProviderSrc = fs.readFileSync(
    path.join(srcDir, "components", "FinanceProvider.tsx"),
    "utf-8"
  );
  assert.match(financeProviderSrc, /DEFAULT_USER_ID/);
  assert.match(
    fs.readFileSync(path.join(srcDir, "components", "finance", "constants.ts"), "utf8"),
    /export const DEFAULT_USER_ID = "personal_tristan"/
  );

  const getRes = await handleSyncGet(new NextRequest("http://localhost:3000/api/sync"));
  assert.equal(getRes.status, 401);
  const getJson = (await getRes.json()) as { error?: string };
  assert.ok(getJson.error);
  assert.equal(/google/i.test(getJson.error), false);

  const postRes = await handleSyncPost(
    new NextRequest("http://localhost:3000/api/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ transactions: [] }),
    })
  );
  assert.equal(postRes.status, 401);
  const postJson = (await postRes.json()) as { error?: string };
  assert.ok(postJson.error);
  assert.equal(/google/i.test(postJson.error), false);
});
