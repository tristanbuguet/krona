import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

import {
  authorizeOrGetSession,
  fetchTransactions,
  fetchAccountBalanceDetails,
  EnableBankingResolvedBalance,
  normalizeEnableBankingTransactions,
  deduplicateCrossAccountBankTransactions,
  formatBankDisplayName,
  computeBankRefreshQuota,
  ENABLE_BANKING_DEFAULT_ASPSP,
} from "@/lib/enableBanking";
import { executeBankIngestionPipeline, reconcileBankAccounts } from "@/lib/bankPipeline";
import { resolveBankAccountDisplayName } from "@/lib/bankFormatting";
import { getSql, ensureUserSyncTable } from "@/lib/db";
import {
  UserFinancialPayload,
  mergeCloudAndLocalData,
  normalizeUserFinancialPayload,
} from "@/lib/cloudSync";
import { BankSessionInfo, RawTransaction, Transaction } from "@/lib/types";
import { getLocalStoreDir, getLocalStoreFile } from "@/lib/localStore";


function readLocalCloudStore(): Record<string, UserFinancialPayload> {
  try {
    if (!fs.existsSync(getLocalStoreFile())) {
      return {};
    }
    const raw = fs.readFileSync(getLocalStoreFile(), "utf-8");
    return JSON.parse(raw) as Record<string, UserFinancialPayload>;
  } catch {
    return {};
  }
}

function writeLocalCloudStore(store: Record<string, UserFinancialPayload>): void {
  try {
    if (!fs.existsSync(getLocalStoreDir())) {
      fs.mkdirSync(getLocalStoreDir(), { recursive: true });
    }
    const tmpFile = `${getLocalStoreFile()}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(store, null, 2), "utf-8");
    fs.renameSync(tmpFile, getLocalStoreFile());
  } catch {
    // Ignore local write errors
  }
}

function parseStateMetadata(stateStr: string): { userId?: string; aspspTitle?: string } {
  if (!stateStr || stateStr.startsWith("krona_")) {
    return {};
  }
  try {
    const decoded = Buffer.from(stateStr, "base64url").toString("utf-8");
    const parsed = JSON.parse(decoded) as { userId?: string; aspspTitle?: string };
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin || "http://localhost:3000";

  try {
    const code = (req.nextUrl.searchParams.get("code") || "").trim();
    const directSessionId = (
      req.nextUrl.searchParams.get("session_id") ||
      req.nextUrl.searchParams.get("sessionId") ||
      ""
    ).trim();
    const stateParam = (req.nextUrl.searchParams.get("state") || "").trim();
    const errorParam = (req.nextUrl.searchParams.get("error") || "").trim();

    if (errorParam) {
      const redirectErrUrl = new URL("/", origin);
      redirectErrUrl.searchParams.set("bank_linked", "false");
      redirectErrUrl.searchParams.set("bank_error", errorParam);
      return NextResponse.redirect(redirectErrUrl);
    }

    if (!code && !directSessionId) {
      const redirectErrUrl = new URL("/", origin);
      redirectErrUrl.searchParams.set("bank_linked", "false");
      redirectErrUrl.searchParams.set("bank_error", "missing_code");
      return NextResponse.redirect(redirectErrUrl);
    }

    const sessionData = code
      ? await authorizeOrGetSession(code, true)
      : await authorizeOrGetSession(directSessionId, false);

    const stateMeta = parseStateMetadata(stateParam);
    const rawUserId = (
      stateMeta.userId ||
      req.nextUrl.searchParams.get("userId") ||
      req.headers.get("x-krona-user-id") ||
      ""
    ).trim();

    const userId = rawUserId || "personal_tristan";

    const rawAspspName = sessionData.aspsp?.name || stateMeta.aspspTitle || ENABLE_BANKING_DEFAULT_ASPSP;
    const firstAccName = sessionData.accounts[0]?.name || sessionData.accounts[0]?.product || "";
    const aspspName = formatBankDisplayName(rawAspspName, firstAccName);
    const aspspCountry = sessionData.aspsp?.country || "FR";
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    const balanceDetails = new Map<string, EnableBankingResolvedBalance>();
    await Promise.allSettled(
      sessionData.accounts.map(async (acc) => {
        const details = await fetchAccountBalanceDetails(acc.uid);
        if (details) {
          balanceDetails.set(acc.uid, details);
        }
      })
    );

    const mappedAccounts: BankSessionInfo["accounts"] = sessionData.accounts.map((acc) => {
      const displayName = resolveBankAccountDisplayName({
        name: acc.name,
        product: acc.product,
        details: acc.details,
        cashAccountType: acc.cash_account_type,
      });
      const bal = balanceDetails.get(acc.uid);
      const idHash = acc.identification_hash || acc.identification_hashes?.[0];
      return {
        uid: acc.uid,
        ...(idHash ? { identificationHash: idHash } : {}),
        iban: acc.account_id?.iban || acc.account_id?.other?.identification,
        name: displayName,
        product: acc.product,
        details: acc.details,
        currency: bal?.currency || acc.currency || "EUR",
        balance: bal?.amount,
        ...(bal?.balanceType ? { balanceType: bal.balanceType } : {}),
        ...(bal ? { balanceUpdatedAt: nowIso } : {}),
        cashAccountType: acc.cash_account_type,
      };
    });

    // Récupérer l'état actuel de l'utilisateur pour fusionner sans perte et préserver le quota existant
    const sql = getSql();
    let existingCloud: Partial<UserFinancialPayload> | null = null;

    if (sql) {
      await ensureUserSyncTable(sql);
      const rows = await sql.query(
        "SELECT data FROM user_sync WHERE user_id = $1 LIMIT 1;",
        [userId]
      );
      if (rows.length > 0) {
        const row = rows[0] as unknown as { data: unknown };
        existingCloud = (
          typeof row.data === "string" ? JSON.parse(row.data) : row.data
        ) as Partial<UserFinancialPayload>;
      }
    } else {
      const store = readLocalCloudStore();
      existingCloud = store[userId] || null;
    }

    const prevSession = existingCloud?.bankSession || existingCloud?.settings?.bankSession || null;
    const prevTimestamps = prevSession?.refreshTimestamps || prevSession?.refreshQuota?.timestamps || [];
    const currentQuota = computeBankRefreshQuota(prevTimestamps, nowMs);

    const bankSession: BankSessionInfo = {
      sessionId: sessionData.session_id,
      aspspName,
      aspspCountry,
      accounts: mappedAccounts,
      connectedAt: nowIso,
      validUntil:
        sessionData.access?.valid_until ||
        new Date(nowMs + 90 * 24 * 3600 * 1000).toISOString(),
      lastSyncedAt: nowIso,
      refreshTimestamps: currentQuota.timestamps,
      refreshQuota: currentQuota,
    };

    const kronaAccounts = reconcileBankAccounts({
      sessionAccounts: mappedAccounts,
      balanceDetails,
      existingAccounts: Array.isArray(existingCloud?.accounts) ? existingCloud.accounts : [],
      previousSessionAccountUids: prevSession?.accounts?.map((a) => a.uid) || [],
      previousSessionAccountHashes:
        prevSession?.accounts?.map((a) => a.identificationHash).filter((h): h is string => Boolean(h)) || [],
      aspspLabel: aspspName,
      nowIso,
      replaceStaleSessionAccounts: Boolean(
        prevSession && formatBankDisplayName(prevSession.aspspName) === aspspName
      ),
    });

    // 1. Déclencher immédiatement l'aspiration des transactions pour tous les comptes en parallèle
    const rawTransactionsList: RawTransaction[] = [];
    const syncWarnings: string[] = [];
    await Promise.allSettled(
      mappedAccounts.map(async (accMeta) => {
        try {
          const ebTxs = await fetchTransactions(sessionData.session_id, accMeta.uid);
          const txAccountLabel = mappedAccounts.length > 1 ? accMeta.name || aspspName : aspspName;
          const normalizedBatch = normalizeEnableBankingTransactions(
            ebTxs,
            txAccountLabel,
            accMeta.uid,
            accMeta.identificationHash
          );
          rawTransactionsList.push(...normalizedBatch);
        } catch (fetchErr) {
          console.warn(`[Enable Banking Callback] fetchTransactions (${accMeta.uid}):`, fetchErr);
          syncWarnings.push(`${accMeta.name || "Un compte"} n'a pas pu être synchronisé.`);
        }
      })
    );
    if (syncWarnings.length > 0) {
      bankSession.lastSyncWarnings = syncWarnings;
    }

    const cleanRawList = deduplicateCrossAccountBankTransactions(
      rawTransactionsList,
      mappedAccounts
    );

    const existingTransactions: Transaction[] = existingCloud?.transactions || [];
    const existingRules = existingCloud?.learningRules || existingCloud?.merchantKnowledge || {};

    // 2. Passer l'ensemble des transactions dans le pipeline standard (purge CSV + déduplication + catégorisation IA serveur)
    const isSandboxSession = rawAspspName.toLowerCase().includes("mock") || rawAspspName.toLowerCase().includes("sandbox");
    const pipelineResult = await executeBankIngestionPipeline({
      rawTransactions: cleanRawList,
      existingTransactions,
      learningRules: existingRules,
      ownerNames: existingCloud?.kronaSettings?.ownerNames,
      aspspLabel: aspspName,
      enableSandboxFallback: isSandboxSession,
      skipAiEnrichment: false,
      purgeCsv: true,
    });

    const incomingUpdate: Partial<UserFinancialPayload> = {
      transactions: pipelineResult.allMergedTransactions,
      accounts: kronaAccounts,
      learningRules: pipelineResult.learningRules,
      bankSession,
      settings: {
        ...(existingCloud?.settings || {}),
        monthlyCap: existingCloud?.settings?.monthlyCap ?? existingCloud?.monthlyCap ?? null,
        monthlyLimitConfig: existingCloud?.settings?.monthlyLimitConfig ?? existingCloud?.monthlyLimitConfig ?? { type: "percent", value: 30 },
        incomeSettings: existingCloud?.settings?.incomeSettings ?? existingCloud?.incomeSettings ?? { salary: 0, aids: 0, autoApply: false },
        categoryBudgets: existingCloud?.settings?.categoryBudgets ?? existingCloud?.categoryBudgets ?? {},
        bankSession,
      },
    };

    const mergedPayload = existingCloud
      ? mergeCloudAndLocalData(incomingUpdate, existingCloud)
      : normalizeUserFinancialPayload(incomingUpdate);

    mergedPayload.transactions = pipelineResult.allMergedTransactions;
    mergedPayload.accounts = kronaAccounts;
    mergedPayload.bankSession = bankSession;
    mergedPayload.settings.bankSession = bankSession;
    mergedPayload.learningRules = pipelineResult.learningRules;
    mergedPayload.merchantKnowledge = pipelineResult.learningRules;

    // 3. Persistance dans la base Neon PostgreSQL (ou fallback store)
    if (sql) {
      await sql.query(
        `INSERT INTO user_sync (user_id, email, data, updated_at)
         VALUES ($1, $2, $3, CURRENT_TIMESTAMP)
         ON CONFLICT (user_id)
         DO UPDATE SET
           data = EXCLUDED.data,
           updated_at = CURRENT_TIMESTAMP;`,
        [userId, null, JSON.stringify(mergedPayload)]
      );
    } else {
      const store = readLocalCloudStore();
      store[userId] = mergedPayload;
      writeLocalCloudStore(store);
    }

    const firstAccountUid = mappedAccounts[0]?.uid || "";
    const redirectSuccessUrl = new URL("/", origin);
    redirectSuccessUrl.searchParams.set("bank_linked", "true");
    redirectSuccessUrl.searchParams.set("bank_connected", "true");
    redirectSuccessUrl.searchParams.set("session_id", sessionData.session_id);
    if (firstAccountUid) {
      redirectSuccessUrl.searchParams.set("account_id", firstAccountUid);
    }

    return NextResponse.redirect(redirectSuccessUrl);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "callback_failed";
    const redirectErrUrl = new URL("/", origin);
    redirectErrUrl.searchParams.set("bank_linked", "false");
    redirectErrUrl.searchParams.set("bank_error", message);
    return NextResponse.redirect(redirectErrUrl);
  }
}
