"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  ReactNode,
} from "react";
import { CATEGORIES, CategoryKey } from "@/lib/categories";
import {
  applyOperationOverrides,
  computeHomeData,
  computeInvestmentsData,
  computeOperationsMeta,
  getAvailableMonths,
  shiftMonthKey,
  toOperationItems,
} from "@/lib/financialEngine";
import type {
  HomeComputedData,
  InvestmentsComputedData,
  MonthKey,
  MonthOption,
  OperationItem,
  OperationsComputedMeta,
} from "@/lib/financeTypes";
import { SEED_ACCOUNTS, SEED_INVESTMENTS_BY_MONTH, SEED_TRANSACTIONS, type SeedInvestmentsMonth } from "@/lib/seedData";
import { formatSyncTime } from "@/lib/settings";
import type {
  AccountInfo,
  BankSessionInfo,
  OperationOverrideMap,
  Transaction,
} from "@/lib/types";
import { usePeriod } from "./PeriodProvider";
import { useSettings } from "./SettingsProvider";

const OVERRIDES_STORAGE_KEY = "krona:operation-overrides:v1";
const DEFAULT_USER_ID = "personal_tristan";

interface FinanceContextValue {
  isLoading: boolean;
  isLiveBankData: boolean;
  bankSession: BankSessionInfo | null;
  consentDaysLeft: number | null;
  accounts: AccountInfo[];
  transactions: Transaction[];
  availableMonths: MonthOption[];
  currentMonthKey: MonthKey;
  referenceDateIso: string;
  homeData: HomeComputedData;
  operations: OperationItem[];
  previousOperations: OperationItem[] | undefined;
  operationsMeta: OperationsComputedMeta;
  investmentsData: InvestmentsComputedData;
  updateOperation: (
    id: string,
    updates: { merchant: string; categoryKey: CategoryKey }
  ) => void;
  isSyncingBank: boolean;
  bankSyncError: string | null;
  bankSyncWarnings: string[];
  refreshBank: () => Promise<void>;
  connectBank: () => Promise<void>;
  disconnectBank: () => Promise<void>;
}

const FinanceContext = createContext<FinanceContextValue | null>(null);

export function FinanceProvider({ children }: { children: ReactNode }) {
  const { selectedMonth, setSelectedMonth } = usePeriod();
  const { settings, isHydrated, updateSettings } = useSettings();

  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [liveTransactions, setLiveTransactions] = useState<Transaction[] | null>(null);
  const [liveAccounts, setLiveAccounts] = useState<AccountInfo[] | null>(null);
  const [liveInvestmentsByMonth, setLiveInvestmentsByMonth] = useState<
    Record<MonthKey, SeedInvestmentsMonth> | undefined
  >(undefined);
  const [bankSession, setBankSession] = useState<BankSessionInfo | null>(null);
  const [overrides, setOverrides] = useState<OperationOverrideMap>({});
  const [isSyncingBank, setIsSyncingBank] = useState(false);
  const [bankSyncError, setBankSyncError] = useState<string | null>(null);
  const [apiSyncWarnings, setApiSyncWarnings] = useState<string[]>([]);

  // Hydrate operation overrides from localStorage + sync server state
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(OVERRIDES_STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && typeof parsed === "object") {
          setOverrides(parsed as OperationOverrideMap);
        }
      }
    } catch {
      // Ignore malformed local overrides
    }

    let cancelled = false;
    fetch(`/api/sync?userId=${encodeURIComponent(DEFAULT_USER_ID)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (cancelled || !json) return;
        const payload = json.data || json.payload;
        if (!payload) return;

        const serverOverrides =
          json.operationOverrides || payload.operationOverrides || {};
        if (serverOverrides && typeof serverOverrides === "object") {
          setOverrides((prev) => {
            const merged: OperationOverrideMap = { ...prev };
            for (const [id, srv] of Object.entries(
              serverOverrides as OperationOverrideMap
            )) {
              const loc = prev[id];
              const srvTs = Date.parse(srv?.updatedAt || "0") || 0;
              const locTs = Date.parse(loc?.updatedAt || "0") || 0;
              if (!loc || srvTs >= locTs) {
                merged[id] = srv;
              }
            }
            try {
              window.localStorage.setItem(
                OVERRIDES_STORAGE_KEY,
                JSON.stringify(merged)
              );
            } catch {
              // Ignore storage quota errors
            }
            return merged;
          });
        }

        const session: BankSessionInfo | null =
          payload.bankSession || payload.settings?.bankSession || null;
        const txs: Transaction[] = Array.isArray(payload.transactions)
          ? payload.transactions
          : [];
        const hasRealBank = Boolean(
          session && txs.some((tx) => tx.source === "bank" || tx.id?.startsWith("eb_"))
        );

        if (session) {
          setBankSession(session);
          if (Array.isArray(session.lastSyncWarnings) && session.lastSyncWarnings.length > 0) {
            setApiSyncWarnings(session.lastSyncWarnings);
          }
        }
        if (hasRealBank) {
          setLiveTransactions(txs);
          if (Array.isArray(payload.accounts) && payload.accounts.length > 0) {
            setLiveAccounts(payload.accounts);
          }
        }
        if (
          payload.investmentsByMonth &&
          typeof payload.investmentsByMonth === "object"
        ) {
          setLiveInvestmentsByMonth(
            payload.investmentsByMonth as Record<MonthKey, SeedInvestmentsMonth>
          );
        }
      })
      .catch(() => {
        // Offline fallback silently ignored
      })
      .finally(() => {
        if (!cancelled) {
          setIsInitialLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const isLoading = !isHydrated || isInitialLoading;
  const isLiveBankData = Boolean(
    settings.bankConnected && bankSession && liveTransactions && liveTransactions.length > 0
  );

  const consentDaysLeft = useMemo(() => {
    if (!bankSession?.validUntil) return null;
    const ms = Date.parse(bankSession.validUntil);
    if (!Number.isFinite(ms)) return null;
    return Math.ceil((ms - Date.now()) / (1000 * 60 * 60 * 24));
  }, [bankSession?.validUntil]);

  const bankSyncWarnings = useMemo(() => {
    if (!settings.bankConnected) return [];
    const list = [...apiSyncWarnings];
    if (consentDaysLeft !== null) {
      if (consentDaysLeft <= 0) {
        list.push("Le consentement bancaire DSP2 a expiré : reconnectez BoursoBank.");
      } else if (consentDaysLeft <= 14) {
        list.push(
          `Accès bancaire valide encore ${consentDaysLeft} jour${consentDaysLeft > 1 ? "s" : ""} : reconnexion bientôt requise.`
        );
      }
    }
    return Array.from(new Set(list.filter((w) => typeof w === "string" && w.trim().length > 0)));
  }, [settings.bankConnected, apiSyncWarnings, consentDaysLeft]);

  const accounts = useMemo(() => {
    if (!settings.bankConnected) return [];
    return isLiveBankData && liveAccounts && liveAccounts.length > 0
      ? liveAccounts
      : SEED_ACCOUNTS;
  }, [settings.bankConnected, isLiveBankData, liveAccounts]);

  const transactions = useMemo(() => {
    if (!settings.bankConnected) return [];
    const base = isLiveBankData && liveTransactions ? liveTransactions : SEED_TRANSACTIONS;
    return applyOperationOverrides(base, overrides);
  }, [settings.bankConnected, isLiveBankData, liveTransactions, overrides]);

  const availableMonths = useMemo(
    () => getAvailableMonths(transactions, "2026-04"),
    [transactions]
  );

  const currentMonthKey = availableMonths[0]?.key ?? "2026-04";

  useEffect(() => {
    if (
      availableMonths.length > 0 &&
      !availableMonths.some((m) => m.key === selectedMonth)
    ) {
      setSelectedMonth(availableMonths[0].key);
    }
  }, [availableMonths, selectedMonth, setSelectedMonth]);

  const referenceDateIso = useMemo(() => {
    if (isLiveBankData) {
      const todayIso = new Date().toISOString().slice(0, 10);
      if (todayIso.slice(0, 7) === currentMonthKey) {
        return todayIso;
      }
    }
    let maxDate = "";
    for (const tx of transactions) {
      if ((tx.month || tx.date.slice(0, 7)) === currentMonthKey && tx.date > maxDate) {
        maxDate = tx.date;
      }
    }
    return maxDate || `${currentMonthKey}-14`;
  }, [isLiveBankData, transactions, currentMonthKey]);

  const homeData = useMemo(
    () =>
      computeHomeData({
        transactions,
        accounts,
        investmentsByMonth: liveInvestmentsByMonth ?? SEED_INVESTMENTS_BY_MONTH,
        settings,
        selectedMonth,
        currentMonthKey,
        referenceDateIso,
      }),
    [
      transactions,
      accounts,
      liveInvestmentsByMonth,
      settings,
      selectedMonth,
      currentMonthKey,
      referenceDateIso,
    ]
  );

  const operations = useMemo(
    () =>
      toOperationItems(
        transactions,
        selectedMonth,
        settings.exclusionRules,
        referenceDateIso
      ),
    [transactions, selectedMonth, settings.exclusionRules, referenceDateIso]
  );

  const previousOperations = useMemo(() => {
    const prevKey = shiftMonthKey(selectedMonth, -1);
    const prevOps = toOperationItems(
      transactions,
      prevKey,
      settings.exclusionRules,
      referenceDateIso
    );
    return prevOps.length > 0 ? prevOps : undefined;
  }, [transactions, selectedMonth, settings.exclusionRules, referenceDateIso]);

  const operationsMeta = useMemo(
    () =>
      computeOperationsMeta({
        transactions,
        settings,
        selectedMonth,
        currentMonthKey,
        referenceDateIso,
      }),
    [transactions, settings, selectedMonth, currentMonthKey, referenceDateIso]
  );

  const investmentsData = useMemo(
    () =>
      computeInvestmentsData({
        selectedMonth,
        settings,
        investmentsByMonth: liveInvestmentsByMonth ?? SEED_INVESTMENTS_BY_MONTH,
      }),
    [selectedMonth, settings, liveInvestmentsByMonth]
  );

  const updateOperation = useCallback(
    (id: string, updates: { merchant: string; categoryKey: CategoryKey }) => {
      const nowIso = new Date().toISOString();
      const nextOverride = {
        name: updates.merchant.trim(),
        categoryKey: updates.categoryKey,
        updatedAt: nowIso,
      };

      setOverrides((prev) => {
        const next = { ...prev, [id]: nextOverride };
        try {
          window.localStorage.setItem(OVERRIDES_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // Ignore storage errors
        }
        return next;
      });

      if (isLiveBankData) {
        setLiveTransactions((prev) =>
          prev
            ? prev.map((tx) =>
                tx.id === id
                  ? {
                      ...tx,
                      name: nextOverride.name || tx.name,
                      categoryKey: updates.categoryKey,
                      type: CATEGORIES[updates.categoryKey].label,
                      isSubscription: updates.categoryKey === "abonnements",
                      updatedAt: nowIso,
                    }
                  : tx
              )
            : prev
        );
      }

      fetch(`/api/transactions/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: DEFAULT_USER_ID,
          merchant: nextOverride.name,
          categoryKey: updates.categoryKey,
        }),
      }).catch(() => {
        // Offline / transient network error safely ignored; localStorage keeps the edit
      });
    },
    [isLiveBankData]
  );

  const refreshBank = useCallback(async () => {
    if (isSyncingBank) return;
    setIsSyncingBank(true);
    setBankSyncError(null);

    try {
      if (bankSession?.sessionId) {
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
          throw new Error(json?.error || "Impossible de synchroniser la banque.");
        }
        if (Array.isArray(json.transactions)) {
          setLiveTransactions(json.transactions);
        }
        if (Array.isArray(json.accounts)) {
          setLiveAccounts(json.accounts);
        }
        if (json.bankSession) {
          setBankSession(json.bankSession);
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
          bankLastSyncTime: formatSyncTime(new Date()),
          bankRefreshesRemaining: remaining,
        });
      } else {
        await new Promise((resolve) => window.setTimeout(resolve, 450));
        setApiSyncWarnings([]);
        updateSettings((prev) => ({
          ...prev,
          bankConnected: true,
          bankLastSyncTime: formatSyncTime(new Date()),
          bankRefreshesRemaining: prev.bankConnected
            ? Math.max(0, prev.bankRefreshesRemaining - 1)
            : prev.bankRefreshesRemaining,
        }));
      }
    } catch (err: unknown) {
      setBankSyncError(
        err instanceof Error ? err.message : "Erreur lors de la synchronisation."
      );
    } finally {
      setIsSyncingBank(false);
    }
  }, [isSyncingBank, bankSession, settings.bankRefreshesRemaining, updateSettings]);

  const connectBank = useCallback(async () => {
    if (isSyncingBank) return;
    setIsSyncingBank(true);
    setBankSyncError(null);

    try {
      await new Promise((resolve) => window.setTimeout(resolve, 450));
      updateSettings((prev) => ({
        ...prev,
        bankConnected: true,
        bankLastSyncTime: formatSyncTime(new Date()),
      }));
    } catch (err: unknown) {
      setBankSyncError(
        err instanceof Error ? err.message : "Impossible de connecter la banque."
      );
    } finally {
      setIsSyncingBank(false);
    }
  }, [isSyncingBank, updateSettings]);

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
      setBankSession(null);
      setLiveTransactions(null);
      setLiveAccounts(null);
    }
    updateSettings({ bankConnected: false });
  }, [isSyncingBank, bankSession, updateSettings]);

  return (
    <FinanceContext.Provider
      value={{
        isLoading,
        isLiveBankData,
        bankSession,
        consentDaysLeft,
        accounts,
        transactions,
        availableMonths,
        currentMonthKey,
        referenceDateIso,
        homeData,
        operations,
        previousOperations,
        operationsMeta,
        investmentsData,
        updateOperation,
        isSyncingBank,
        bankSyncError,
        bankSyncWarnings,
        refreshBank,
        connectBank,
        disconnectBank,
      }}
    >
      {children}
    </FinanceContext.Provider>
  );
}

export function useFinance(): FinanceContextValue {
  const ctx = useContext(FinanceContext);
  if (!ctx) {
    throw new Error("useFinance must be used within a FinanceProvider");
  }
  return ctx;
}

export function useBankSync() {
  const {
    isSyncingBank,
    bankSyncError,
    bankSyncWarnings,
    consentDaysLeft,
    refreshBank,
    connectBank,
    disconnectBank,
  } = useFinance();
  return {
    isSyncingBank,
    bankSyncError,
    bankSyncWarnings,
    consentDaysLeft,
    refreshBank,
    connectBank,
    disconnectBank,
  };
}
