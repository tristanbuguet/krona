"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PortfolioNewsItem, PositionItem } from "@/lib/financeTypes";
import { computePortfolioSummary } from "@/lib/investmentCalculations";
import type { InvestmentsData } from "@/lib/types";
import { PALETTE } from "@/lib/palette";

/** Actualités des 6 premières positions, rechargées quand la composition du portefeuille change. */
export function usePortfolioNews({
  investments,
  positions,
  isDemoMode,
  isInitialLoading,
}: {
  investments: InvestmentsData;
  positions: readonly Pick<PositionItem, "ticker" | "accentColor">[];
  isDemoMode: boolean;
  isInitialLoading: boolean;
}) {
  const [portfolioNews, setPortfolioNews] = useState<PortfolioNewsItem[]>([]);
  const [isLoadingNews, setIsLoadingNews] = useState(false);
  const [newsError, setNewsError] = useState<string | null>(null);
  const lastLoadedNewsSignatureRef = useRef<string | null>(null);
  const newsQueryAssetsRef = useRef<
    Array<{ symbol: string; name: string; ticker: string; accentColor: string }>
  >([]);

  const newsQueryAssets = useMemo(() => {
    if (isDemoMode) return [];
    const colorByTicker = new Map(
      positions.map((p) => [p.ticker, p.accentColor || PALETTE.brandBlue])
    );
    const summary = computePortfolioSummary(investments);
    return summary.positions.slice(0, 6).map((pos) => {
      const shortTicker = pos.symbol.replace(/\.(PA|DE|AS|L|SW|MI)$/i, "");
      return {
        symbol: pos.symbol,
        name: pos.name,
        ticker: shortTicker,
        accentColor: colorByTicker.get(shortTicker) || PALETTE.brandBlue,
      };
    });
  }, [isDemoMode, investments, positions]);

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

  return { portfolioNews, isLoadingNews, newsError, refreshPortfolioNews };
}
