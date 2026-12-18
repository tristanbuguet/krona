"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MarketHistoryPoint, MarketQuote } from "@/lib/investmentCalculations";
import type { InvestmentOrder } from "@/lib/types";

/** Rafraîchissement silencieux : toutes les minutes en séance, toutes les 10 minutes sinon. */
const LIVE_REFRESH_OPEN_MS = 60_000;
const LIVE_REFRESH_CLOSED_MS = 600_000;

export interface IntradayMarketData {
  histories: Record<string, MarketHistoryPoint[]>;
  fetchedAt: number;
}

/**
 * Cours et historiques de marché des positions réelles (1 an, plus l'historique complet
 * si le premier ordre a plus d'un an). Rechargés dès que la liste des titres change.
 * Ensuite, les cours et la séance du jour se mettent à jour en silence, sans indicateur de
 * chargement, tant que l'onglet est visible (et dès qu'on y revient).
 */
export function useMarketData({
  orders,
  isDemoMode,
  isInitialLoading,
}: {
  orders: readonly InvestmentOrder[];
  isDemoMode: boolean;
  isInitialLoading: boolean;
}) {
  const [marketQuotes, setMarketQuotes] = useState<Record<string, MarketQuote>>({});
  const [marketHistories, setMarketHistories] = useState<Record<string, MarketHistoryPoint[]>>({});
  const [isLoadingMarket, setIsLoadingMarket] = useState(false);
  const [marketError, setMarketError] = useState<string | null>(null);
  const [intraday, setIntraday] = useState<IntradayMarketData | null>(null);
  const lastLiveRef = useRef(0);

  const activeSymbolsKey = useMemo(() => {
    const syms = Array.from(
      new Set(
        orders
          .map((o) => o.symbol.trim().toUpperCase())
          .filter(Boolean)
      )
    ).sort();
    return syms.join(",");
  }, [orders]);

  const earliestOrderDate = useMemo(() => {
    let min = "";
    for (const ord of orders) {
      if (ord.date && (!min || ord.date < min)) min = ord.date;
    }
    return min;
  }, [orders]);

  const refreshMarketData = useCallback(async () => {
    if (isDemoMode || !activeSymbolsKey) {
      setMarketQuotes({});
      setMarketHistories({});
      setIntraday(null);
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

  // Cours en direct : requête 1 jour (cours, clôture de la veille, séance en 5 min).
  const refreshLive = useCallback(async () => {
    if (isDemoMode || !activeSymbolsKey) return;
    if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
    lastLiveRef.current = Date.now();
    try {
      const res = await fetch("/api/market/portfolio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ symbols: activeSymbolsKey.split(","), range: "1d" }),
      });
      if (!res.ok) return;
      const json = (await res.json()) as {
        quotes?: Record<string, MarketQuote>;
        histories?: Record<string, MarketHistoryPoint[]>;
      };
      const liveQuotes = json.quotes ?? {};
      if (Object.keys(liveQuotes).length > 0) {
        setMarketQuotes((prev) => ({ ...prev, ...liveQuotes }));
      }
      setIntraday({ histories: json.histories ?? {}, fetchedAt: Date.now() });
    } catch {
      // Hors ligne : on garde les derniers cours, la prochaine tentative suivra.
    }
  }, [isDemoMode, activeSymbolsKey]);

  const isMarketOpen = useMemo(
    () => Object.values(marketQuotes).some((q) => q.marketState === "REGULAR"),
    [marketQuotes]
  );

  useEffect(() => {
    // Après le chargement complet, pour que ses cours n'écrasent pas des cours plus récents.
    if (isInitialLoading || isLoadingMarket || isDemoMode || !activeSymbolsKey) return;
    const interval = isMarketOpen ? LIVE_REFRESH_OPEN_MS : LIVE_REFRESH_CLOSED_MS;
    if (Date.now() - lastLiveRef.current > interval) void refreshLive();
    const timer = window.setInterval(() => void refreshLive(), interval);
    const onVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - lastLiveRef.current > 30_000) {
        void refreshLive();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [isInitialLoading, isLoadingMarket, isDemoMode, activeSymbolsKey, isMarketOpen, refreshLive]);

  return {
    marketQuotes,
    marketHistories,
    intraday,
    isLoadingMarket,
    marketError,
    refreshMarketData,
  };
}
