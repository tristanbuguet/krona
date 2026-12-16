"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { MarketHistoryPoint, MarketQuote } from "@/lib/investmentCalculations";
import type { InvestmentOrder } from "@/lib/types";

/**
 * Cours et historiques de marché des positions réelles (1 an, plus l'historique complet
 * si le premier ordre a plus d'un an). Rechargés dès que la liste des titres change.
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

  return { marketQuotes, marketHistories, isLoadingMarket, marketError, refreshMarketData };
}
