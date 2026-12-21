"use client";

import { useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
import { useFinance } from "@/components/FinanceProvider";
import type { InvestmentsComputedData, PortfolioNewsItem } from "@/lib/financeTypes";
import { MediaBrandIcon } from "./MediaBrandIcon";

interface PortfolioNewsCardProps {
  data: InvestmentsComputedData;
}

const NEWS_PAGE_SIZE = 4;

export function PortfolioNewsCard({ data }: PortfolioNewsCardProps) {
  const {
    isDemoMode,
    investments,
    portfolioNews,
    isLoadingNews,
    newsError,
    refreshPortfolioNews,
  } = useFinance();
  const [setIndex, setSetIndex] = useState(0);

  const hasPositions = isDemoMode
    ? data.newsSets.length > 0
    : investments.orders.length > 0 && data.positions.length > 0;

  const sets = useMemo(() => {
    if (isDemoMode) return data.newsSets;
    if (portfolioNews.length === 0) return [];
    const chunks: PortfolioNewsItem[][] = [];
    for (let i = 0; i < portfolioNews.length; i += NEWS_PAGE_SIZE) {
      chunks.push(portfolioNews.slice(i, i + NEWS_PAGE_SIZE));
    }
    return chunks;
  }, [isDemoMode, data.newsSets, portfolioNews]);

  const activeNews = sets.length > 0 ? sets[setIndex % sets.length] ?? [] : [];
  const isRefreshing = isLoadingNews;

  async function handleRefresh() {
    if (isDemoMode) {
      if (sets.length === 0) return;
      setSetIndex((prev) => (prev + 1) % sets.length);
      return;
    }
    if (isLoadingNews || !hasPositions) return;
    const updated = await refreshPortfolioNews(true);
    if (updated) {
      setSetIndex((prev) => prev + 1);
    }
  }

  return (
    <article
      aria-label="Actualités du portefeuille"
      className="flex flex-col gap-4 rounded-[18px] border border-line bg-surface p-5 sm:p-6"
    >
      {/* Header */}
      <div className="flex min-h-[32px] items-center justify-between gap-3">
        <h2 className="truncate text-[17px] font-semibold tracking-tight text-foreground">
          Actualités
        </h2>

        <button
          type="button"
          onClick={() => void handleRefresh()}
          disabled={isRefreshing || !hasPositions}
          aria-label="Actualiser les actualités"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-control text-muted-foreground transition-colors duration-200 hover:bg-control-hover hover:text-foreground active:scale-[0.96] disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 stroke-[1.75] transition-transform duration-300 ${
              isRefreshing ? "animate-spin" : ""
            }`}
          />
        </button>
      </div>

      {/* Fixed-height container aligned with Home bottom cards (h-[248px]) */}
      <div className="relative h-[248px] min-h-0">
        {isLoadingNews && activeNews.length === 0 ? (
          <div
            className="flex h-full flex-col gap-1 animate-pulse"
            aria-busy="true"
            aria-label="Chargement des actualités"
          >
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="-mx-2.5 flex h-[59px] shrink-0 items-center justify-between gap-3 rounded-[12px] px-2.5"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <div className="h-6 w-6 shrink-0 rounded-[5px] bg-control" />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="h-3.5 w-4/5 rounded bg-control" />
                    <div className="h-2.5 w-1/2 rounded bg-control/70" />
                  </div>
                </div>
                <div className="h-5 w-12 shrink-0 rounded-[5px] bg-control" />
              </div>
            ))}
          </div>
        ) : newsError && activeNews.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center rounded-[12px] border border-dashed border-line px-4 text-center">
            <p className="text-[13px] text-negative-soft">{newsError}</p>
          </div>
        ) : activeNews.length === 0 ? (
          <div className="flex h-full items-center justify-center rounded-[12px] border border-dashed border-line px-4 text-center">
            <p className="text-[13px] text-subtle">
              {!isDemoMode && !hasPositions
                ? "Ajoutez une position pour suivre ses actualités."
                : "Aucune actualité récente pour vos actifs."}
            </p>
          </div>
        ) : (
          <div className="-mx-2.5 flex h-full flex-col gap-1 overflow-y-auto overflow-x-hidden px-2.5 no-scrollbar">
            {activeNews.map((item) => (
              <a
                key={item.url || item.id}
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex h-[59px] shrink-0 items-center justify-between gap-3 rounded-[12px] px-2.5 transition-colors duration-150 hover:bg-control"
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
                    <p title={item.title} className="truncate text-[14px] font-medium text-foreground">
                      {item.title}
                    </p>
                    <p className="truncate text-[12px] text-subtle tabular-nums">
                      {item.source} · {item.publishedAt}
                    </p>
                  </div>
                </div>

                {/* Right: Discrete asset ticker tag */}
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-[5px] bg-control px-2 py-0.5 text-[12px] font-medium text-text-soft tabular-nums">
                  <span
                    aria-hidden="true"
                    style={{ backgroundColor: item.accentColor }}
                    className="h-1.5 w-1.5 rounded-full"
                  />
                  {item.tickerTag}
                </span>
              </a>
            ))}
          </div>
        )}
      </div>
    </article>
  );
}
