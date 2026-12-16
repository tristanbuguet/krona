import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { CATEGORIES, CategoryKey, resolveCategoryKey } from "@/lib/categories";
import {
  buildManualLearningRulesForCorrection,
  findMatchingMerchantTransactionIds,
} from "@/lib/categorization";
import {
  UserFinancialPayload,
  normalizeUserFinancialPayload,
} from "@/lib/cloudSync";
import { getSql, ensureUserSyncTable } from "@/lib/db";

export const dynamic = "force-dynamic";

const DATA_DIR = path.join(process.cwd(), ".krona-cloud");
const STORE_FILE = path.join(DATA_DIR, "users-cloud-store.json");

function readLocalCloudStore(): Record<string, UserFinancialPayload> {
  try {
    if (!fs.existsSync(STORE_FILE)) return {};
    return JSON.parse(fs.readFileSync(STORE_FILE, "utf-8")) as Record<string, UserFinancialPayload>;
  } catch {
    return {};
  }
}

function writeLocalCloudStore(store: Record<string, UserFinancialPayload>): void {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmpFile = `${STORE_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(store, null, 2), "utf-8");
    fs.renameSync(tmpFile, STORE_FILE);
  } catch {
    // Ignore local write errors
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const txId = decodeURIComponent(id || "").trim();
    if (!txId) {
      return NextResponse.json(
        { success: false, error: "Identifiant de transaction manquant" },
        { status: 400 }
      );
    }

    const body = (await req.json()) as {
      userId?: string;
      merchant?: string;
      name?: string;
      categoryKey?: CategoryKey;
      category?: string;
      /** « single » : n'applique qu'à cette opération, sans règle apprise (rattachement d'un remboursement). */
      scope?: "merchant" | "single";
    };
    const singleScope = body.scope === "single";

    const userId = (
      body?.userId ||
      req.headers.get("x-krona-user-id") ||
      req.headers.get("x-user-id") ||
      "personal_tristan"
    ).trim();

    const merchant = (body?.merchant || body?.name || "").trim();
    const categoryKey = body?.categoryKey
      ? resolveCategoryKey(body.categoryKey)
      : body?.category
        ? resolveCategoryKey(body.category)
        : undefined;

    if (!merchant && !categoryKey) {
      return NextResponse.json(
        { success: false, error: "Aucune modification fournie" },
        { status: 400 }
      );
    }

    const nowIso = new Date().toISOString();
    const sql = getSql();
    let payload: UserFinancialPayload;

    if (sql) {
      await ensureUserSyncTable(sql);
      const rows = await sql.query(
        "SELECT data FROM user_sync WHERE user_id = $1 LIMIT 1;",
        [userId]
      );
      const existing =
        rows.length > 0
          ? ((typeof (rows[0] as { data: unknown }).data === "string"
              ? JSON.parse((rows[0] as { data: string }).data)
              : (rows[0] as { data: unknown }).data) as Partial<UserFinancialPayload>)
          : null;
      payload = normalizeUserFinancialPayload(existing);
    } else {
      const store = readLocalCloudStore();
      payload = normalizeUserFinancialPayload(store[userId] || null);
    }

    const targetTx = payload.transactions.find((tx) => tx.id === txId);
    const matchedIds =
      targetTx && !singleScope
        ? new Set(findMatchingMerchantTransactionIds(targetTx, payload.transactions))
        : new Set([txId]);

    const nextOverrides = { ...(payload.operationOverrides || {}) };
    const nextRules = { ...(payload.learningRules || {}) };

    if (targetTx && !singleScope) {
      const resolvedKey =
        categoryKey ?? targetTx.categoryKey ?? resolveCategoryKey(targetTx.type);
      const nextName = merchant || targetTx.name;
      Object.assign(
        nextRules,
        buildManualLearningRulesForCorrection({
          originalName: targetTx.name,
          originalRawLabel: targetTx.rawLabel || targetTx.rawName,
          nextMerchantName: nextName,
          categoryKey: resolvedKey,
          amount: targetTx.amount,
          nowIso,
        })
      );
    }

    const updatedIds: string[] = [];
    const nextTransactions = payload.transactions.map((tx) => {
      if (!matchedIds.has(tx.id)) return tx;
      const resolvedKey = categoryKey ?? tx.categoryKey ?? resolveCategoryKey(tx.type);
      const label = CATEGORIES[resolvedKey].label;
      const nextName = merchant || tx.name;
      const isSub = tx.amount < 0 && resolvedKey === "abonnements";
      const isInternal = resolvedKey === "autre" ? Boolean(tx.isInternalTransfer) : false;

      nextOverrides[tx.id] = {
        ...(nextOverrides[tx.id] || {}),
        name: nextName,
        categoryKey: resolvedKey,
        updatedAt: nowIso,
      };
      updatedIds.push(tx.id);

      return {
        ...tx,
        name: nextName,
        categoryKey: resolvedKey,
        type: label,
        isSubscription: isSub,
        isRecurring: isSub,
        isInternalTransfer: isInternal,
        excludeFromSpending: isInternal,
        excludeFromIncome: isInternal,
        updatedAt: nowIso,
      };
    });

    if (updatedIds.length === 0) {
      nextOverrides[txId] = {
        ...(nextOverrides[txId] || {}),
        ...(merchant ? { name: merchant } : {}),
        ...(categoryKey ? { categoryKey } : {}),
        updatedAt: nowIso,
      };
      updatedIds.push(txId);
    }

    const updatedPayload: UserFinancialPayload = {
      ...payload,
      transactions: nextTransactions,
      learningRules: nextRules,
      merchantKnowledge: nextRules,
      operationOverrides: nextOverrides,
      lastUpdated: nowIso,
      updatedAt: nowIso,
    };

    if (sql) {
      await sql.query(
        `INSERT INTO user_sync (user_id, email, data, updated_at)
         VALUES ($1, $2, $3, CURRENT_TIMESTAMP)
         ON CONFLICT (user_id)
         DO UPDATE SET
           data = EXCLUDED.data,
           updated_at = CURRENT_TIMESTAMP;`,
        [userId, null, JSON.stringify(updatedPayload)]
      );
    } else {
      const store = readLocalCloudStore();
      store[userId] = updatedPayload;
      writeLocalCloudStore(store);
    }

    return NextResponse.json(
      {
        success: true,
        id: txId,
        updatedIds,
        updatedCount: updatedIds.length,
        override: nextOverrides[txId],
        learningRules: nextRules,
        updatedAt: nowIso,
      },
      { status: 200 }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Transaction PATCH error";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
