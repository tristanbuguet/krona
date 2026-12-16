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
  PortfolioNewsItem,
} from "@/lib/financeTypes";
import { mergeInvestmentsData, normalizeInvestmentsData } from "@/lib/cloudSync";
import {
  computePortfolioSummary,
  type MarketHistoryPoint,
  type MarketQuote,
} from "@/lib/investmentCalculations";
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

const OVERRIDES_STORAGE_KEY = "krona:operation-overrides:v1";
const INVESTMENTS_STORAGE_KEY = "krona:investments:v1";
const DEFAULT_USER_ID = "personal_tristan";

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
  bankSyncError: string | null;
  bankSyncWarnings: string[];
  refreshBank: () => Promise<void>;
  connectBank: () => Promise<void>;
  disconnectBank: () => Promise<void>;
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
  const [marketQuotes, setMarketQuotes] = useState<Record<string, MarketQuote>>({});
  const [marketHistories, setMarketHistories] = useState<Record<string, MarketHistoryPoint[]>>({});
  const [isLoadingMarket, setIsLoadingMarket] = useState(false);
  const [marketError, setMarketError] = useState<string | null>(null);
  const [portfolioNews, setPortfolioNews] = useState<PortfolioNewsItem[]>([]);
  const [isLoadingNews, setIsLoadingNews] = useState(false);
  const [newsError, setNewsError] = useState<string | null>(null);
  const lastLoadedNewsSignatureRef = useRef<string | null>(null);
  const newsQueryAssetsRef = useRef<
    Array<{ symbol: string; name: string; ticker: string; accentColor: string }>
  >([]);
  const [bankSession, setBankSession] = useState<BankSessionInfo | null>(null);
  const [overrides, setOverrides] = useState<OperationOverrideMap>({});
  const [isSyncingBank, setIsSyncingBank] = useState(false);
  const [isRecategorizing, setIsRecategorizing] = useState(false);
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

  const activeSymbolsKey = useMemo(() => {
    const syms = Array.from(
      new Set(
        investments.orders
          .map((o) => o.symbol.trim().toUpperCase())
          .filter(Boolean)
      )
    ).sort();
    return syms.join(",");
  }, [investments.orders]);

  const earliestOrderDate = useMemo(() => {
    let min = "";
    for (const ord of investments.orders) {
      if (ord.date && (!min || ord.date < min)) min = ord.date;
    }
    return min;
  }, [investments.orders]);

  const refreshMarketData = useCallback(async () => {
    if (isDemoMode || !activeSymbolsKey) {
      setMarketQuotes({});
      setMarketHistories({});
      setMarketError(null);
      return;
    }

    const symbols = activeSymbolsKey.split(",").filter(Boolean);
    if (symbols.length === 0) return;

    setIsLoadingMarket(true);
    setMarketError(null);
    try {
      const needsMax =
        Boolean(earliestOrderDate) &&
        Date.now() - Date.parse(`${earliestOrderDate}T00:00:00Z`) > 360 * 86400 * 1000;

      const [res1y, resMax] = await Promise.all([
        fetch("/api/market/portfolio", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ symbols, range: "1y" }),
        }),
        needsMax
          ? fetch("/api/market/portfolio", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                symbols,
                range: "max",
                earliestDate: earliestOrderDate,
              }),
            })
          : Promise.resolve(null),
      ]);

      if (!res1y.ok) {
        const errJson = (await res1y.json().catch(() => ({}))) as { error?: string };
        throw new Error(errJson.error || "Impossible de récupérer les cours boursiers.");
      }

      const json1y = (await res1y.json()) as {
        quotes?: Record<string, MarketQuote>;
        histories?: Record<string, MarketHistoryPoint[]>;
      };

      let mergedHistories: Record<string, MarketHistoryPoint[]> = json1y.histories || {};
      if (resMax && resMax.ok) {
        const jsonMax = (await resMax.json()) as {
          histories?: Record<string, MarketHistoryPoint[]>;
        };
        if (jsonMax.histories) {
          const combined: Record<string, MarketHistoryPoint[]> = { ...mergedHistories };
          for (const sym of symbols) {
            const older = jsonMax.histories[sym] || [];
            const recent = mergedHistories[sym] || [];
            const byDate = new Map<string, MarketHistoryPoint>();
            for (const pt of older) byDate.set(pt.date, pt);
            for (const pt of recent) byDate.set(pt.date, pt);
            combined[sym] = Array.from(byDate.values()).sort(
              (a, b) => a.timestamp - b.timestamp
            );
          }
          mergedHistories = combined;
        }
      }

      setMarketQuotes(json1y.quotes || {});
      setMarketHistories(mergedHistories);
    } catch (err: unknown) {
      setMarketError(
        err instanceof Error
          ? err.message
          : "Impossible de charger les cours en direct."
      );
    } finally {
      setIsLoadingMarket(false);
    }
  }, [isDemoMode, activeSymbolsKey, earliestOrderDate]);

  useEffect(() => {
    if (isInitialLoading) return;
    void refreshMarketData();
  }, [isInitialLoading, refreshMarketData]);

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
    return prevOps.length > 0 ? prevOps : undefined;
  }, [transactions, selectedMonth, effectiveExclusionRules, referenceDateIso]);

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

  const newsQueryAssets = useMemo(() => {
    if (isDemoMode) return [];
    const colorByTicker = new Map(
      investmentsData.positions.map((p) => [p.ticker, p.accentColor || "#4566ff"])
    );
    const summary = computePortfolioSummary(investments);
    return summary.positions.slice(0, 6).map((pos) => {
      const shortTicker = pos.symbol.replace(/\.(PA|DE|AS|L|SW|MI)$/i, "");
      return {
        symbol: pos.symbol,
        name: pos.name,
        ticker: shortTicker,
        accentColor: colorByTicker.get(shortTicker) || "#4566ff",
      };
    });
  }, [isDemoMode, investments, investmentsData.positions]);

  newsQueryAssetsRef.current = newsQueryAssets;

  const newsAssetsSignature = useMemo(
    () => newsQueryAssets.map((a) => `${a.symbol}:${a.name}`).join("|"),
    [newsQueryAssets]
  );

  const refreshPortfolioNews = useCallback(
    async (forceRefresh = false): Promise<boolean> => {
      if (isDemoMode) {
        setPortfolioNews([]);
        setNewsError(null);
        lastLoadedNewsSignatureRef.current = null;
        return false;
      }

      const assets = newsQueryAssetsRef.current;
      if (assets.length === 0) {
        setPortfolioNews([]);
        setNewsError(null);
        lastLoadedNewsSignatureRef.current = "";
        return false;
      }

      if (!forceRefresh && lastLoadedNewsSignatureRef.current === newsAssetsSignature) {
        return false;
      }

      setIsLoadingNews(true);
      setNewsError(null);
      try {
        const res = await fetch("/api/market/news", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            assets,
            forceRefresh,
            limit: 8,
          }),
        });
        const json = (await res.json()) as {
          news?: PortfolioNewsItem[];
          error?: string;
        };
        if (!res.ok) {
          throw new Error(json.error || "Impossible de charger les actualités.");
        }
        const items = Array.isArray(json.news) ? json.news : [];
        setPortfolioNews(items);
        lastLoadedNewsSignatureRef.current = newsAssetsSignature;
        return true;
      } catch (err: unknown) {
        setNewsError(
          err instanceof Error
            ? err.message
            : "Impossible de charger les actualités."
        );
        return false;
      } finally {
        setIsLoadingNews(false);
      }
    },
    [isDemoMode, newsAssetsSignature]
  );

  useEffect(() => {
    if (isInitialLoading) return;
    void refreshPortfolioNews(false);
  }, [isInitialLoading, refreshPortfolioNews]);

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

      fetch(`/api/transactions/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: DEFAULT_USER_ID,
          merchant: nextName,
          categoryKey: updates.categoryKey,
          scope: singleScope ? "single" : "merchant",
        }),
      }).catch(() => {
        // Offline / transient network error safely ignored; localStorage keeps the edit
      });
    },
    [isLiveBankData, transactions]
  );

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
  }, [isRecategorizing, orphanBankCount]);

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
  }, [isSyncingBank]);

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
  }, [isSyncingBank, bankSession, updateSettings]);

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
        orphanBankCount,
        isRecategorizing,
        recategorizeBankOrphans,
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
