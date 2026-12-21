"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  ReactNode,
} from "react";
import { CATEGORIES, CategoryKey } from "@/lib/categories";
import { findMatchingMerchantTransactionIds } from "@/lib/categorization";
import {
  applyOperationOverrides,
  computeHomeData,
  computeInvestmentsData,
  computeOperationsMeta,
  cutMonthToDay,
  getAvailableMonths,
  previousMonthCutoffDay,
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
  PortfolioNewsItem,
} from "@/lib/financeTypes";
import { mergeInvestmentsData, normalizeInvestmentsData } from "@/lib/cloudSync";
import type { MarketHistoryPoint, MarketQuote } from "@/lib/investmentCalculations";
import { SEED_ACCOUNTS, SEED_INVESTMENTS_BY_MONTH, SEED_TRANSACTIONS, type SeedInvestmentsMonth } from "@/lib/seedData";
import { formatSyncTime, getEffectiveExclusionRules } from "@/lib/settings";
import {
  createEmptyInvestmentsData,
  type AccountInfo,
  type BankSessionInfo,
  type InvestmentOrder,
  type InvestmentsData,
  type OperationOverrideMap,
  type Transaction,
} from "@/lib/types";
import { usePeriod } from "./PeriodProvider";
import { useSettings } from "./SettingsProvider";
import { useMarketData, type IntradayMarketData } from "./finance/useMarketData";
import { usePortfolioNews } from "./finance/usePortfolioNews";
import { useBankActions } from "./finance/useBankActions";
import type { BankSyncResult } from "@/lib/bank/syncResult";
import { UNDO_WINDOW_MS, restoreEntries, restoreTransactions } from "@/lib/operationUndo";
import { ReclassUndoToast } from "./operations/ReclassUndoToast";
import { DEFAULT_USER_ID } from "./finance/constants";

const OVERRIDES_STORAGE_KEY = "krona:operation-overrides:v1";
const INVESTMENTS_STORAGE_KEY = "krona:investments:v1";

function formatBankCallbackError(rawError: string | null): string {
  const err = (rawError || "").trim();
  if (!err || err === "callback_failed") {
    return "La connexion avec BoursoBank via Enable Banking a échoué. Réessayez.";
  }
  if (err === "missing_code") {
    return "Authentification bancaire annulée ou code d'autorisation manquant.";
  }
  if (err === "access_denied") {
    return "Autorisation d'accès bancaire refusée ou annulée.";
  }
  return err;
}

interface FinanceContextValue {
  isLoading: boolean;
  isLiveBankData: boolean;
  isDemoMode: boolean;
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
  investments: InvestmentsData;
  marketQuotes: Record<string, MarketQuote>;
  marketHistories: Record<string, MarketHistoryPoint[]>;
  /** Séance du jour (5 min), mise à jour en silence avec les cours. */
  intraday: IntradayMarketData | null;
  isLoadingMarket: boolean;
  marketError: string | null;
  portfolioNews: PortfolioNewsItem[];
  isLoadingNews: boolean;
  newsError: string | null;
  refreshPortfolioNews: (forceRefresh?: boolean) => Promise<boolean>;
  addInvestmentOrder: (order: InvestmentOrder) => void;
  updateInvestmentOrder: (order: InvestmentOrder) => void;
  deleteInvestmentOrder: (orderId: string) => void;
  refreshMarketData: () => Promise<void>;
  updateOperation: (
    id: string,
    updates: { merchant: string; categoryKey: CategoryKey },
    options?: { scope?: "merchant" | "single" }
  ) => void;
  /** Dernier reclassement encore annulable (UNDO_WINDOW_MS), sinon null. */
  lastReclass: LastReclass | null;
  undoLastReclass: () => void;
  orphanBankCount: number;
  isRecategorizing: boolean;
  recategorizeBankOrphans: () => Promise<{
    ok: boolean;
    recategorizedCount: number;
    remainingAutreCount: number;
    message: string;
    error?: string;
  }>;
  isSyncingBank: boolean;
  /** Dernière synchro réussie : nombre d'opérations nouvelles (affiché quelques secondes). */
  lastBankSyncResult: BankSyncResult | null;
  bankSyncError: string | null;
  bankSyncWarnings: string[];
  refreshBank: () => Promise<void>;
  connectBank: () => Promise<void>;
  disconnectBank: () => Promise<void>;
}

export interface LastReclass {
  /** Change à chaque reclassement : relance l'affichage même pour un résultat identique. */
  key: number;
  count: number;
  categoryKey: CategoryKey;
}

interface PendingReclass {
  timer: number;
  send: () => void;
  undo: () => void;
}

const FinanceContext = createContext<FinanceContextValue | null>(null);

export function FinanceProvider({ children }: { children: ReactNode }) {
  const { selectedMonth, setSelectedMonth } = usePeriod();
  const { settings, isHydrated, updateSettings, reconcileSettings } = useSettings();

  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [liveTransactions, setLiveTransactions] = useState<Transaction[] | null>(null);
  const [liveAccounts, setLiveAccounts] = useState<AccountInfo[] | null>(null);
  const [liveInvestmentsByMonth, setLiveInvestmentsByMonth] = useState<
    Record<MonthKey, SeedInvestmentsMonth> | undefined
  >(undefined);
  const [investments, setInvestments] = useState<InvestmentsData>(() => createEmptyInvestmentsData());
  const [bankSession, setBankSession] = useState<BankSessionInfo | null>(null);
  const [overrides, setOverrides] = useState<OperationOverrideMap>({});
  const [bankSyncError, setBankSyncError] = useState<string | null>(null);
  const [apiSyncWarnings, setApiSyncWarnings] = useState<string[]>([]);

  // Hydrate operation overrides, handle OAuth callback params, and sync server state
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(OVERRIDES_STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && typeof parsed === "object") {
          setOverrides(parsed as OperationOverrideMap);
        }
      }
      const storedInv = window.localStorage.getItem(INVESTMENTS_STORAGE_KEY);
      if (storedInv) {
        const parsedInv = JSON.parse(storedInv);
        if (parsedInv && typeof parsedInv === "object") {
          setInvestments(normalizeInvestmentsData(parsedInv as Partial<InvestmentsData>));
        }
      }
    } catch {
      // Ignore malformed local storage
    }

    const urlParams = new URLSearchParams(window.location.search);
    const bankLinkedParam = urlParams.get("bank_linked");
    const bankConnectedParam = urlParams.get("bank_connected");
    const bankErrorParam = urlParams.get("bank_error");
    const callbackSessionId = urlParams.get("session_id");
    const hasCallbackParams = Boolean(
      bankLinkedParam !== null ||
        bankConnectedParam !== null ||
        bankErrorParam !== null ||
        callbackSessionId !== null ||
        urlParams.has("account_id")
    );

    if (hasCallbackParams) {
      const cleanUrl = new URL(window.location.href);
      ["bank_linked", "bank_connected", "bank_error", "session_id", "account_id"].forEach(
        (param) => cleanUrl.searchParams.delete(param)
      );
      window.history.replaceState({}, "", cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
    }

    if (bankLinkedParam === "false" || bankErrorParam) {
      setBankSyncError(formatBankCallbackError(bankErrorParam));
    }

    const isCallbackSuccess = bankLinkedParam === "true" || bankConnectedParam === "true";

    let cancelled = false;

    const applyCloudPayload = (
      payload: Record<string, unknown> | null,
      rootJson?: Record<string, unknown> | null
    ): boolean => {
      if (!payload) return false;

      const serverOverrides =
        (rootJson?.operationOverrides as OperationOverrideMap | undefined) ||
        (payload.operationOverrides as OperationOverrideMap | undefined) ||
        {};
      if (serverOverrides && typeof serverOverrides === "object") {
        setOverrides((prev) => {
          const merged: OperationOverrideMap = { ...prev };
          for (const [id, srv] of Object.entries(serverOverrides)) {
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

      if (
        payload.investmentsByMonth &&
        typeof payload.investmentsByMonth === "object"
      ) {
        setLiveInvestmentsByMonth(
          payload.investmentsByMonth as Record<MonthKey, SeedInvestmentsMonth>
        );
      }

      if (payload.investments && typeof payload.investments === "object") {
        const cloudInv = payload.investments as Partial<InvestmentsData>;
        setInvestments((prev) => {
          const merged = mergeInvestmentsData(prev, cloudInv);
          try {
            window.localStorage.setItem(INVESTMENTS_STORAGE_KEY, JSON.stringify(merged));
          } catch {
            // Ignore storage quota errors
          }
          return merged;
        });
      }

      const payloadSettings = payload.settings as
        | { bankSession?: BankSessionInfo | null }
        | undefined;
      const session: BankSessionInfo | null =
        (payload.bankSession as BankSessionInfo | null | undefined) ||
        payloadSettings?.bankSession ||
        null;

      if (session?.sessionId) {
        const txs: Transaction[] = Array.isArray(payload.transactions)
          ? (payload.transactions as Transaction[])
          : [];
        const accs: AccountInfo[] = Array.isArray(payload.accounts)
          ? (payload.accounts as AccountInfo[])
          : [];

        setBankSession(session);
        setLiveTransactions(txs);
        setLiveAccounts(accs);
        setApiSyncWarnings(
          Array.isArray(session.lastSyncWarnings)
            ? session.lastSyncWarnings.filter((w): w is string => typeof w === "string")
            : []
        );

        const lastSyncDate = session.lastSyncedAt ? new Date(session.lastSyncedAt) : null;
        const formattedSyncTime =
          lastSyncDate && !Number.isNaN(lastSyncDate.getTime())
            ? formatSyncTime(lastSyncDate)
            : isCallbackSuccess
              ? formatSyncTime(new Date())
              : undefined;
        const remaining =
          typeof session.refreshQuota?.remaining === "number"
            ? session.refreshQuota.remaining
            : undefined;

        reconcileSettings({
          bankConnected: true,
          demoMode: false,
          ...(formattedSyncTime ? { bankLastSyncTime: formattedSyncTime } : {}),
          ...(typeof remaining === "number" ? { bankRefreshesRemaining: remaining } : {}),
        });
        return true;
      }

      return false;
    };

    fetch(`/api/sync?userId=${encodeURIComponent(DEFAULT_USER_ID)}`, {
      cache: "no-store",
    })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as Record<string, unknown>;
      })
      .then(async (json) => {
        if (cancelled) return;
        if (!json) return;

        const payload = (json.data || json.payload || null) as Record<string, unknown> | null;
        const hasSession = applyCloudPayload(payload, json);

        if (!hasSession && isCallbackSuccess && callbackSessionId) {
          // Recovery sync if OAuth redirect completed before initial cloud state was read
          const syncRes = await fetch("/api/bank/sync", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              userId: DEFAULT_USER_ID,
              sessionId: callbackSessionId,
            }),
          });
          if (syncRes.ok && !cancelled) {
            const syncJson = (await syncRes.json()) as Record<string, unknown>;
            const syncPayload = (syncJson.data || {
              bankSession: syncJson.bankSession,
              transactions: syncJson.allTransactions ?? syncJson.transactions,
              accounts: syncJson.accounts,
            }) as Record<string, unknown>;
            applyCloudPayload(syncPayload, syncJson);
          }
          return;
        }

        if (!hasSession) {
          setBankSession(null);
          setLiveTransactions(null);
          setLiveAccounts(null);
          reconcileSettings({ bankConnected: false });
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
  }, [reconcileSettings]);

  const isLoading = !isHydrated || isInitialLoading;
  const isLiveBankData = Boolean(bankSession?.sessionId && liveTransactions !== null);
  const isDemoMode = Boolean(settings.demoMode && !isLiveBankData);

  const consentDaysLeft = useMemo(() => {
    if (!bankSession?.validUntil) return null;
    const ms = Date.parse(bankSession.validUntil);
    if (!Number.isFinite(ms)) return null;
    return Math.ceil((ms - Date.now()) / (1000 * 60 * 60 * 24));
  }, [bankSession?.validUntil]);

  const bankSyncWarnings = useMemo(() => {
    if (!isLiveBankData) return [];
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
  }, [isLiveBankData, apiSyncWarnings, consentDaysLeft]);

  const accounts = useMemo(() => {
    if (isLiveBankData) {
      return liveAccounts ?? [];
    }
    if (isDemoMode) {
      return SEED_ACCOUNTS;
    }
    return [];
  }, [isLiveBankData, isDemoMode, liveAccounts]);

  const transactions = useMemo(() => {
    if (isLiveBankData) {
      return applyOperationOverrides(liveTransactions ?? [], overrides);
    }
    if (isDemoMode) {
      return applyOperationOverrides(SEED_TRANSACTIONS, overrides);
    }
    return [];
  }, [isLiveBankData, isDemoMode, liveTransactions, overrides]);

  const fallbackMonthKey = useMemo(
    () => (isDemoMode ? "2026-04" : new Date().toISOString().slice(0, 7)),
    [isDemoMode]
  );

  const availableMonths = useMemo(
    () => getAvailableMonths(transactions, fallbackMonthKey),
    [transactions, fallbackMonthKey]
  );

  const currentMonthKey = availableMonths[0]?.key ?? fallbackMonthKey;

  useEffect(() => {
    if (
      availableMonths.length > 0 &&
      !availableMonths.some((m) => m.key === selectedMonth)
    ) {
      setSelectedMonth(availableMonths[0].key);
    }
  }, [availableMonths, selectedMonth, setSelectedMonth]);

  const referenceDateIso = useMemo(() => {
    if (!isDemoMode) {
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
  }, [isDemoMode, transactions, currentMonthKey]);

  const { marketQuotes, marketHistories, intraday, isLoadingMarket, marketError, refreshMarketData } =
    useMarketData({ orders: investments.orders, isDemoMode, isInitialLoading });

  const persistInvestments = useCallback((nextInvestments: InvestmentsData) => {
    try {
      window.localStorage.setItem(INVESTMENTS_STORAGE_KEY, JSON.stringify(nextInvestments));
    } catch {
      // Ignore storage quota errors
    }
    const nowIso = new Date().toISOString();
    fetch("/api/sync", {
      method: "POST",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userId: DEFAULT_USER_ID,
        investments: nextInvestments,
        updatedAt: nowIso,
      }),
    }).catch(() => {
      // Offline / transient network error safely ignored; localStorage retains the update
    });
  }, []);

  const addInvestmentOrder = useCallback(
    (order: InvestmentOrder) => {
      setInvestments((prev) => {
        const next: InvestmentsData = {
          ...prev,
          orders: [order, ...prev.orders].sort((a, b) => {
            if (a.date !== b.date) return b.date.localeCompare(a.date);
            return b.id.localeCompare(a.id);
          }),
          deletedOrderIds: (prev.deletedOrderIds || []).filter((id) => id !== order.id),
        };
        persistInvestments(next);
        return next;
      });
    },
    [persistInvestments]
  );

  const updateInvestmentOrder = useCallback(
    (order: InvestmentOrder) => {
      setInvestments((prev) => {
        const exists = prev.orders.some((o) => o.id === order.id);
        const nextOrders = exists
          ? prev.orders.map((o) => (o.id === order.id ? order : o))
          : [order, ...prev.orders];
        const next: InvestmentsData = {
          ...prev,
          orders: [...nextOrders].sort((a, b) => {
            if (a.date !== b.date) return b.date.localeCompare(a.date);
            return b.id.localeCompare(a.id);
          }),
          deletedOrderIds: (prev.deletedOrderIds || []).filter((id) => id !== order.id),
        };
        persistInvestments(next);
        return next;
      });
    },
    [persistInvestments]
  );

  const deleteInvestmentOrder = useCallback(
    (orderId: string) => {
      setInvestments((prev) => {
        const nextDeleted = Array.from(new Set([...(prev.deletedOrderIds || []), orderId]));
        const next: InvestmentsData = {
          ...prev,
          orders: prev.orders.filter((o) => o.id !== orderId),
          deletedOrderIds: nextDeleted,
        };
        persistInvestments(next);
        return next;
      });
    },
    [persistInvestments]
  );

  const homeData = useMemo(
    () =>
      computeHomeData({
        transactions,
        accounts,
        ...(isDemoMode
          ? { investmentsByMonth: liveInvestmentsByMonth ?? SEED_INVESTMENTS_BY_MONTH }
          : {
              realInvestments: investments,
              marketQuotes,
              marketHistories,
            }),
        settings,
        selectedMonth,
        currentMonthKey,
        referenceDateIso,
      }),
    [
      transactions,
      accounts,
      isDemoMode,
      liveInvestmentsByMonth,
      investments,
      marketQuotes,
      marketHistories,
      settings,
      selectedMonth,
      currentMonthKey,
      referenceDateIso,
    ]
  );

  const effectiveExclusionRules = useMemo(
    () => getEffectiveExclusionRules(settings),
    [settings]
  );

  const operations = useMemo(
    () =>
      toOperationItems(
        transactions,
        selectedMonth,
        effectiveExclusionRules,
        referenceDateIso
      ),
    [transactions, selectedMonth, effectiveExclusionRules, referenceDateIso]
  );

  const previousOperations = useMemo(() => {
    const prevKey = shiftMonthKey(selectedMonth, -1);
    const prevOps = toOperationItems(
      transactions,
      prevKey,
      effectiveExclusionRules,
      referenceDateIso
    );
    if (prevOps.length === 0) return undefined;
    // Comparaison à date : même nombre de jours que le mois en cours.
    return cutMonthToDay(
      prevOps,
      prevKey,
      previousMonthCutoffDay(selectedMonth, currentMonthKey, referenceDateIso)
    );
  }, [transactions, selectedMonth, currentMonthKey, effectiveExclusionRules, referenceDateIso]);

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
        ...(isDemoMode
          ? { investmentsByMonth: liveInvestmentsByMonth ?? SEED_INVESTMENTS_BY_MONTH }
          : {
              realInvestments: investments,
              marketQuotes,
              marketHistories,
            }),
      }),
    [
      selectedMonth,
      settings,
      isDemoMode,
      liveInvestmentsByMonth,
      investments,
      marketQuotes,
      marketHistories,
    ]
  );

  const { portfolioNews, isLoadingNews, newsError, refreshPortfolioNews } = usePortfolioNews({
    investments,
    positions: investmentsData.positions,
    isDemoMode,
    isInitialLoading,
  });

  const orphanBankCount = useMemo(
    () =>
      transactions.filter(
        (tx) =>
          (tx.source === "bank" || tx.id.startsWith("eb_")) &&
          !tx.isInternalTransfer &&
          (tx.categoryKey === "autre" || tx.type === "Autre")
      ).length,
    [transactions]
  );

  // Reclassement en attente d'envoi : annulable tant que le délai court.
  const pendingReclassRef = useRef<PendingReclass | null>(null);
  const [lastReclass, setLastReclass] = useState<LastReclass | null>(null);

  const flushPendingReclass = useCallback(() => {
    const pending = pendingReclassRef.current;
    if (!pending) return;
    window.clearTimeout(pending.timer);
    pendingReclassRef.current = null;
    pending.send();
  }, []);

  const undoLastReclass = useCallback(() => {
    const pending = pendingReclassRef.current;
    if (!pending) return;
    window.clearTimeout(pending.timer);
    pendingReclassRef.current = null;
    pending.undo();
    setLastReclass(null);
  }, []);

  // Page quittée ou masquée pendant le délai : l'envoi part tout de suite (keepalive).
  useEffect(() => {
    function handleHide() {
      if (document.visibilityState === "hidden") flushPendingReclass();
    }
    window.addEventListener("pagehide", flushPendingReclass);
    document.addEventListener("visibilitychange", handleHide);
    return () => {
      window.removeEventListener("pagehide", flushPendingReclass);
      document.removeEventListener("visibilitychange", handleHide);
      flushPendingReclass();
    };
  }, [flushPendingReclass]);

  const updateOperation = useCallback(
    (
      id: string,
      updates: { merchant: string; categoryKey: CategoryKey },
      options?: { scope?: "merchant" | "single" }
    ) => {
      const nowIso = new Date().toISOString();
      const nextName = updates.merchant.trim();
      const singleScope = options?.scope === "single";
      const targetTx = transactions.find((tx) => tx.id === id);
      // « single » : rattachement d'un remboursement, sans propagation au marchand ni règle apprise.
      const matchedIds =
        targetTx && !singleScope
          ? findMatchingMerchantTransactionIds(targetTx, transactions)
          : [id];
      const matchedSet = new Set(matchedIds);

      // Un seul reclassement annulable à la fois : le précédent part maintenant.
      flushPendingReclass();
      const previousOverrides: Record<string, OperationOverrideMap[string] | undefined> = {};
      for (const matchedId of matchedIds) previousOverrides[matchedId] = overrides[matchedId];
      const previousLive: Record<string, Transaction> = {};
      if (isLiveBankData && liveTransactions) {
        for (const tx of liveTransactions) {
          if (matchedSet.has(tx.id)) previousLive[tx.id] = tx;
        }
      }

      const nextOverride = {
        name: nextName,
        categoryKey: updates.categoryKey,
        updatedAt: nowIso,
      };

      setOverrides((prev) => {
        const next = { ...prev };
        for (const matchedId of matchedIds) {
          next[matchedId] = { ...nextOverride };
        }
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
            ? prev.map((tx) => {
                if (!matchedSet.has(tx.id)) return tx;
                const isInternal =
                  updates.categoryKey === "autre" ? Boolean(tx.isInternalTransfer) : false;
                return {
                  ...tx,
                  name: nextName || tx.name,
                  categoryKey: updates.categoryKey,
                  type: CATEGORIES[updates.categoryKey].label,
                  isSubscription: tx.amount < 0 && updates.categoryKey === "abonnements",
                  isRecurring: tx.amount < 0 && updates.categoryKey === "abonnements",
                  isInternalTransfer: isInternal,
                  excludeFromSpending: isInternal,
                  excludeFromIncome: isInternal,
                  updatedAt: nowIso,
                };
              })
            : prev
        );
      }

      const send = () => {
        fetch(`/api/transactions/${encodeURIComponent(id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          keepalive: true,
          body: JSON.stringify({
            userId: DEFAULT_USER_ID,
            merchant: nextName,
            categoryKey: updates.categoryKey,
            scope: singleScope ? "single" : "merchant",
          }),
        }).catch(() => {
          // Offline / transient network error safely ignored; localStorage keeps the edit
        });
      };

      const undo = () => {
        setOverrides((prev) => {
          const next = restoreEntries(prev, previousOverrides);
          try {
            window.localStorage.setItem(OVERRIDES_STORAGE_KEY, JSON.stringify(next));
          } catch {
            // Ignore storage errors
          }
          return next;
        });
        if (Object.keys(previousLive).length > 0) {
          setLiveTransactions((prev) => (prev ? restoreTransactions(prev, previousLive) : prev));
        }
      };

      const key = Date.now();
      pendingReclassRef.current = {
        send,
        undo,
        timer: window.setTimeout(() => {
          pendingReclassRef.current = null;
          send();
          setLastReclass((current) => (current?.key === key ? null : current));
        }, UNDO_WINDOW_MS),
      };
      setLastReclass({ key, count: matchedIds.length, categoryKey: updates.categoryKey });
    },
    [isLiveBankData, liveTransactions, overrides, transactions, flushPendingReclass]
  );

  const {
    isSyncingBank,
    lastSyncResult: lastBankSyncResult,
    isRecategorizing,
    recategorizeBankOrphans,
    connectBank,
    refreshBank,
    disconnectBank,
  } = useBankActions({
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
  });

  return (
    <FinanceContext.Provider
      value={{
        isLoading,
        isLiveBankData,
        isDemoMode,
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
        investments,
        marketQuotes,
        marketHistories,
        intraday,
        isLoadingMarket,
        marketError,
        portfolioNews,
        isLoadingNews,
        newsError,
        refreshPortfolioNews,
        addInvestmentOrder,
        updateInvestmentOrder,
        deleteInvestmentOrder,
        refreshMarketData,
        updateOperation,
        lastReclass,
        undoLastReclass,
        orphanBankCount,
        isRecategorizing,
        recategorizeBankOrphans,
        isSyncingBank,
        lastBankSyncResult,
        bankSyncError,
        bankSyncWarnings,
        refreshBank,
        connectBank,
        disconnectBank,
      }}
    >
      {children}
      <ReclassUndoToast />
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
    lastBankSyncResult,
    isRecategorizing,
    orphanBankCount,
    bankSyncError,
    bankSyncWarnings,
    consentDaysLeft,
    refreshBank,
    connectBank,
    disconnectBank,
    recategorizeBankOrphans,
  } = useFinance();
  return {
    isSyncingBank,
    lastBankSyncResult,
    isRecategorizing,
    orphanBankCount,
    bankSyncError,
    bankSyncWarnings,
    consentDaysLeft,
    refreshBank,
    connectBank,
    disconnectBank,
    recategorizeBankOrphans,
  };
}
