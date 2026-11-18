import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { GET as handleSyncGet, POST as handleSyncPost } from "../src/app/api/sync/route";

test("Phase 2 — Suppression complète de Google OAuth et passage en mode personnel dédié", async () => {
  const srcDir = path.join(process.cwd(), "src");

  // 1. La route API /api/auth/google doit être supprimée
  assert.equal(
    fs.existsSync(path.join(srcDir, "app", "api", "auth", "google", "route.ts")),
    false
  );

  // 2. Aucun résidu Google OAuth / GSI dans les composants et routes modifiés
  const checkedFiles = [
    path.join(srcDir, "components", "AuthProvider.tsx"),
    path.join(srcDir, "components", "AccountPopover.tsx"),
    path.join(srcDir, "components", "Sidebar.tsx"),
    path.join(srcDir, "components", "Dashboard.tsx"),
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

  // 3. Vérification de l'identifiant personnel unique dans AuthProvider.tsx
  const authProviderSrc = fs.readFileSync(
    path.join(srcDir, "components", "AuthProvider.tsx"),
    "utf-8"
  );
  assert.match(authProviderSrc, /export const PERSONAL_USER_ID = "personal_tristan"/);
  assert.match(authProviderSrc, /isAuthenticated:\s*true/);
  assert.match(authProviderSrc, /localStorage\.removeItem\("krona_google_user_v1"\)/);

  // 4. Vérification de la réponse 401 de /api/sync sans mention à Google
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
