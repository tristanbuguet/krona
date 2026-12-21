"use client";

import { useCallback, useState, type Dispatch, type SetStateAction } from "react";
import { formatSyncTime, type KronaSettings } from "@/lib/settings";
import type { AccountInfo, BankSessionInfo, Transaction } from "@/lib/types";
import type { BankSyncResult } from "@/lib/bank/syncResult";
import { DEFAULT_USER_ID } from "./constants";

/**
 * Actions bancaires : connexion Enable Banking, synchronisation, déconnexion et
 * recatégorisation IA des opérations restées dans « Autre ».
 */
export function useBankActions({
  bankSession,
  setBankSession,
  setLiveTransactions,
  setLiveAccounts,
  setBankSyncError,
  setApiSyncWarnings,
  isDemoMode,
  orphanBankCount,
  settings,
  updateSettings,
  reconcileSettings,
}: {
  bankSession: BankSessionInfo | null;
  setBankSession: Dispatch<SetStateAction<BankSessionInfo | null>>;
  setLiveTransactions: Dispatch<SetStateAction<Transaction[] | null>>;
  setLiveAccounts: Dispatch<SetStateAction<AccountInfo[] | null>>;
  setBankSyncError: Dispatch<SetStateAction<string | null>>;
  setApiSyncWarnings: Dispatch<SetStateAction<string[]>>;
  isDemoMode: boolean;
  orphanBankCount: number;
  settings: Pick<KronaSettings, "bankRefreshesRemaining">;
  updateSettings: (
    updater: Partial<KronaSettings> | ((prev: KronaSettings) => KronaSettings)
  ) => void;
  reconcileSettings: (patch: Partial<KronaSettings>) => void;
}) {
  const [isSyncingBank, setIsSyncingBank] = useState(false);
  const [isRecategorizing, setIsRecategorizing] = useState(false);
  const [lastSyncResult, setLastSyncResult] = useState<BankSyncResult | null>(null);

  const recategorizeBankOrphans = useCallback(async () => {
    if (isRecategorizing) {
      return {
        ok: false,
        recategorizedCount: 0,
        remainingAutreCount: orphanBankCount,
        message: "Une analyse IA est déjà en cours.",
      };
    }

    setIsRecategorizing(true);
    try {
      const res = await fetch("/api/bank/recategorize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: DEFAULT_USER_ID,
          dryRun: false,
        }),
      });
      const json = (await res.json()) as {
        success?: boolean;
        recategorizedCount?: number;
        remainingAutreCount?: number;
        transactions?: Transaction[];
        aiError?: string | null;
        error?: string;
        message?: string;
      };

      if (!res.ok || json.success === false) {
        const errMsg =
          json.error || "Impossible de relancer la catégorisation Gemini.";
        return {
          ok: false,
          recategorizedCount: 0,
          remainingAutreCount: orphanBankCount,
          message: errMsg,
          error: errMsg,
        };
      }

      if (Array.isArray(json.transactions)) {
        setLiveTransactions(json.transactions);
      }

      const count = typeof json.recategorizedCount === "number" ? json.recategorizedCount : 0;
      const remaining =
        typeof json.remainingAutreCount === "number"
          ? json.remainingAutreCount
          : Math.max(0, orphanBankCount - count);

      if (json.aiError) {
        return {
          ok: false,
          recategorizedCount: count,
          remainingAutreCount: remaining,
          message: json.aiError,
          error: json.aiError,
        };
      }

      const feedback =
        count > 0
          ? `${count} opération${count > 1 ? "s" : ""} recatégorisée${count > 1 ? "s" : ""} avec succès.`
          : remaining === 0
            ? "Aucune opération bancaire restante dans « Autre »."
            : `Aucune nouvelle catégorie trouvée (${remaining} opération${remaining > 1 ? "s" : ""} toujours dans « Autre »).`;

      return {
        ok: true,
        recategorizedCount: count,
        remainingAutreCount: remaining,
        message: feedback,
      };
    } catch (err: unknown) {
      const errMsg =
        err instanceof Error
          ? err.message
          : "Erreur réseau lors de la recatégorisation IA.";
      return {
        ok: false,
        recategorizedCount: 0,
        remainingAutreCount: orphanBankCount,
        message: errMsg,
        error: errMsg,
      };
    } finally {
      setIsRecategorizing(false);
    }
  }, [isRecategorizing, orphanBankCount, setLiveTransactions]);

  const connectBank = useCallback(async () => {
    if (isSyncingBank) return;
    setIsSyncingBank(true);
    setBankSyncError(null);

    try {
      const res = await fetch("/api/bank/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: DEFAULT_USER_ID,
          aspspTitle: "Boursorama Banque",
          country: "FR",
          redirectUrl: `${window.location.origin}/api/bank/callback`,
        }),
      });
      const json = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !json?.url) {
        throw new Error(
          json?.error || "Impossible d'initialiser la connexion Enable Banking."
        );
      }
      window.location.assign(json.url);
    } catch (err: unknown) {
      setBankSyncError(
        err instanceof Error ? err.message : "Impossible de connecter la banque."
      );
      setIsSyncingBank(false);
    }
  }, [isSyncingBank, setBankSyncError]);

  const refreshBank = useCallback(async () => {
    if (isSyncingBank) return;

    if (!bankSession?.sessionId) {
      if (isDemoMode) {
        setIsSyncingBank(true);
        setBankSyncError(null);
        await new Promise((resolve) => window.setTimeout(resolve, 450));
        updateSettings({
          bankLastSyncTime: formatSyncTime(new Date()),
        });
        setLastSyncResult({ addedCount: 0, at: Date.now() });
        setIsSyncingBank(false);
        return;
      }
      await connectBank();
      return;
    }

    setIsSyncingBank(true);
    setBankSyncError(null);

    try {
      const res = await fetch("/api/bank/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: DEFAULT_USER_ID,
          bankSession,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        if (json?.bankSession) {
          setBankSession(json.bankSession);
        }
        if (typeof json?.refreshQuota?.remaining === "number") {
          reconcileSettings({ bankRefreshesRemaining: json.refreshQuota.remaining });
        }
        throw new Error(json?.error || "Impossible de synchroniser la banque.");
      }

      const fullTransactions = Array.isArray(json.allTransactions)
        ? (json.allTransactions as Transaction[])
        : Array.isArray(json.data?.transactions)
          ? (json.data.transactions as Transaction[])
          : Array.isArray(json.transactions)
            ? (json.transactions as Transaction[])
            : null;
      if (fullTransactions !== null) {
        setLiveTransactions(fullTransactions);
      }

      const nextAccounts = Array.isArray(json.accounts)
        ? (json.accounts as AccountInfo[])
        : Array.isArray(json.data?.accounts)
          ? (json.data.accounts as AccountInfo[])
          : null;
      if (nextAccounts !== null) {
        setLiveAccounts(nextAccounts);
      }

      if (json.bankSession) {
        setBankSession(json.bankSession);
      } else if (json.data?.bankSession) {
        setBankSession(json.data.bankSession);
      }

      const nextWarnings = Array.isArray(json.warnings)
        ? json.warnings.filter((w: unknown): w is string => typeof w === "string")
        : Array.isArray(json.bankSession?.lastSyncWarnings)
          ? json.bankSession.lastSyncWarnings.filter(
              (w: unknown): w is string => typeof w === "string"
            )
          : [];
      setApiSyncWarnings(nextWarnings);
      const remaining =
        typeof json.refreshQuota?.remaining === "number"
          ? json.refreshQuota.remaining
          : Math.max(0, settings.bankRefreshesRemaining - 1);

      updateSettings({
        bankConnected: true,
        demoMode: false,
        bankLastSyncTime: formatSyncTime(new Date()),
        bankRefreshesRemaining: remaining,
      });
      setLastSyncResult({
        addedCount: typeof json.addedCount === "number" ? json.addedCount : 0,
        at: Date.now(),
      });
    } catch (err: unknown) {
      setBankSyncError(
        err instanceof Error ? err.message : "Erreur lors de la synchronisation."
      );
    } finally {
      setIsSyncingBank(false);
    }
  }, [
    isSyncingBank,
    bankSession,
    isDemoMode,
    settings.bankRefreshesRemaining,
    updateSettings,
    reconcileSettings,
    connectBank,
    setBankSession,
    setBankSyncError,
    setApiSyncWarnings,
    setLiveAccounts,
    setLiveTransactions,
  ]);

  const disconnectBank = useCallback(async () => {
    if (isSyncingBank) return;
    setBankSyncError(null);
    setApiSyncWarnings([]);
    if (bankSession?.sessionId) {
      try {
        await fetch("/api/bank/disconnect", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId: DEFAULT_USER_ID, bankSession }),
        });
      } catch {
        // Ignore network disconnect error
      }
    }
    setBankSession(null);
    setLiveTransactions(null);
    setLiveAccounts(null);
    updateSettings({
      bankConnected: false,
      demoMode: false,
      bankLastSyncTime: "—",
      bankRefreshesRemaining: 4,
    });
  }, [
    isSyncingBank,
    bankSession,
    updateSettings,
    setBankSession,
    setBankSyncError,
    setApiSyncWarnings,
    setLiveAccounts,
    setLiveTransactions,
  ]);

  return {
    isSyncingBank,
    lastSyncResult,
    isRecategorizing,
    recategorizeBankOrphans,
    connectBank,
    refreshBank,
    disconnectBank,
  };
}
