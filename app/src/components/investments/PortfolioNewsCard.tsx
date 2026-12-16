"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowUpRight, RefreshCw } from "lucide-react";
import { useFinance } from "@/components/FinanceProvider";
import type { InvestmentsComputedData, PortfolioNewsItem } from "@/lib/financeTypes";
import { computePortfolioSummary } from "@/lib/investmentCalculations";
import { MediaBrandIcon } from "./MediaBrandIcon";

interface PortfolioNewsCardProps {
  data: InvestmentsComputedData;
}

const NEWS_PAGE_SIZE = 4;

export function PortfolioNewsCard({ data }: PortfolioNewsCardProps) {
  const { isDemoMode, investments } = useFinance();
  const [setIndex, setSetIndex] = useState(0);
  const [liveNews, setLiveNews] = useState<PortfolioNewsItem[]>([]);
  const [isLoadingNews, setIsLoadingNews] = useState(false);
  const [newsError, setNewsError] = useState<string | null>(null);

  const positionColorByTicker = useMemo(
    () => new Map(data.positions.map((p) => [p.ticker, p.accentColor || "#4566ff"])),
    [data.positions]
  );

  const queryAssets = useMemo(() => {
    if (isDemoMode) return [];
    const summary = computePortfolioSummary(investments);
    return summary.positions.slice(0, 6).map((pos) => {
      const shortTicker = pos.symbol.replace(/\.(PA|DE|AS|L|SW|MI)$/i, "");
      return {
        symbol: pos.symbol,
        name: pos.name,
        ticker: shortTicker,
        accentColor: positionColorByTicker.get(shortTicker) || "#4566ff",
      };
    });
  }, [isDemoMode, investments, positionColorByTicker]);

  const assetsSignature = useMemo(
    () => queryAssets.map((a) => `${a.symbol}:${a.name}`).join("|"),
    [queryAssets]
  );

  const loadLiveNews = useCallback(
    async (forceRefresh = false) => {
      if (isDemoMode) return;
      if (queryAssets.length === 0) {
        setLiveNews([]);
        setNewsError(null);
        return;
      }

      setIsLoadingNews(true);
      setNewsError(null);
      try {
        const res = await fetch("/api/market/news", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            assets: queryAssets,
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
        setLiveNews(items);
        if (forceRefresh) {
          setSetIndex((prev) =>
            items.length > NEWS_PAGE_SIZE ? (prev + 1) % Math.ceil(items.length / NEWS_PAGE_SIZE) : 0
          );
        } else {
          setSetIndex(0);
        }
      } catch (err: unknown) {
        setNewsError(
          err instanceof Error
            ? err.message
            : "Impossible de charger les actualités."
        );
      } finally {
        setIsLoadingNews(false);
      }
    },
    [isDemoMode, queryAssets]
  );

  useEffect(() => {
    if (isDemoMode) return;
    void loadLiveNews(false);
  }, [isDemoMode, assetsSignature, loadLiveNews]);

  const sets = useMemo(() => {
    if (isDemoMode) return data.newsSets;
    if (liveNews.length === 0) return [];
    const chunks: PortfolioNewsItem[][] = [];
    for (let i = 0; i < liveNews.length; i += NEWS_PAGE_SIZE) {
      chunks.push(liveNews.slice(i, i + NEWS_PAGE_SIZE));
    }
    return chunks;
  }, [isDemoMode, data.newsSets, liveNews]);

  const activeNews = sets.length > 0 ? sets[setIndex % sets.length] ?? [] : [];
  const isRefreshing = isLoadingNews;

  function handleRefresh() {
    if (isDemoMode) {
      if (sets.length === 0) return;
      setSetIndex((prev) => (prev + 1) % sets.length);
      return;
    }
    if (isLoadingNews || queryAssets.length === 0) return;
    void loadLiveNews(true);
  }

  return (
    <article
      aria-label="Actualités du portefeuille"
      className="flex flex-col gap-4 rounded-[18px] border border-[#2b2b2d] bg-[#121214] p-5 sm:p-6"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <h2 className="truncate text-[17px] font-semibold tracking-tight text-[#f5f5f5]">
          Actualités
        </h2>

        <button
          type="button"
          onClick={handleRefresh}
          disabled={isRefreshing || (isDemoMode ? sets.length === 0 : queryAssets.length === 0)}
          aria-label="Actualiser les actualités"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#1c1c1e] text-[#a0a0a2] transition-colors duration-200 hover:bg-[#242428] hover:text-[#f5f5f5] active:scale-[0.96] disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 stroke-[1.75] transition-transform duration-300 ${
              isRefreshing ? "animate-spin" : ""
            }`}
          />
        </button>
      </div>

      {/* Borderless DataRow-aligned clickable news list */}
      <div className="flex flex-1 flex-col justify-center gap-1">
        {isLoadingNews && activeNews.length === 0 ? (
          <div className="space-y-1.5 animate-pulse" aria-busy="true" aria-label="Chargement des actualités">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="flex h-[52px] items-center justify-between gap-3 rounded-[12px] px-2 py-2"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <div className="h-6 w-6 shrink-0 rounded-md bg-[#1c1c1e]" />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="h-3.5 w-4/5 rounded bg-[#1c1c1e]" />
                    <div className="h-2.5 w-1/2 rounded bg-[#1c1c1e]/70" />
                  </div>
                </div>
                <div className="h-5 w-12 shrink-0 rounded-[5px] bg-[#1c1c1e]" />
              </div>
            ))}
          </div>
        ) : newsError && activeNews.length === 0 ? (
          <div className="flex flex-1 min-h-[180px] flex-col items-center justify-center rounded-[12px] border border-dashed border-[#2b2b2d] px-4 text-center">
            <p className="text-[13px] text-[#ffb085]">{newsError}</p>
          </div>
        ) : activeNews.length === 0 ? (
          <div className="flex flex-1 min-h-[180px] items-center justify-center rounded-[12px] border border-dashed border-[#2b2b2d] px-4 text-center">
            <p className="text-[13px] text-[#8e8e92]">
              {!isDemoMode && queryAssets.length === 0
                ? "Ajoutez une position pour suivre ses actualités."
                : "Aucune actualité récente pour vos actifs."}
            </p>
          </div>
        ) : (
          activeNews.map((item) => (
            <a
              key={item.id}
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className="group -mx-2.5 flex items-center justify-between gap-3 rounded-[12px] px-2.5 py-2.5 transition-colors duration-150 hover:bg-[#1c1c1e]"
            >
              {/* Left: Media logo + Title & Source/Date */}
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <div
                  aria-hidden="true"
                  className="flex h-9 w-7 shrink-0 items-center justify-center"
                >
                  <MediaBrandIcon source={item.source} url={item.sourceUrl || item.url} />
                </div>

                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-medium text-[#f5f5f5]">
                    {item.title}
                  </p>
                  <p className="truncate text-[12px] text-[#8e8e92] tabular-nums">
                    {item.source} · {item.publishedAt}
                  </p>
                </div>
              </div>

              {/* Right: Discrete asset ticker tag + hover-only external arrow */}
              <div className="flex shrink-0 items-center gap-1.5">
                <span className="inline-flex items-center gap-1.5 rounded-[5px] bg-[#1c1c1e] px-2 py-0.5 text-[11px] font-medium text-[#d4d4d8] tabular-nums">
                  <span
                    aria-hidden="true"
                    style={{ backgroundColor: item.accentColor }}
                    className="h-1.5 w-1.5 rounded-full"
                  />
                  {item.tickerTag}
                </span>
                <ArrowUpRight
                  aria-hidden="true"
                  className="h-3.5 w-3.5 text-[#8e8e92] opacity-0 transition-opacity duration-150 group-hover:opacity-100"
                />
              </div>
            </a>
          ))
        )}
      </div>
    </article>
  );
}
