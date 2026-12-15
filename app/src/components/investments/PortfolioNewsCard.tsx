"use client";

import { useState } from "react";
import { ArrowUpRight, RefreshCw } from "lucide-react";
import type { InvestmentsComputedData } from "@/lib/financeTypes";
import { MediaBrandIcon } from "./MediaBrandIcon";

interface PortfolioNewsCardProps {
  data: InvestmentsComputedData;
}

export function PortfolioNewsCard({ data }: PortfolioNewsCardProps) {
  const [setIndex, setSetIndex] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const sets = data.newsSets;
  const activeNews = sets.length > 0 ? sets[setIndex % sets.length] ?? [] : [];

  function handleRefresh() {
    if (sets.length === 0) return;
    setIsRefreshing(true);
    setSetIndex((prev) => (prev + 1) % sets.length);
    window.setTimeout(() => {
      setIsRefreshing(false);
    }, 360);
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
          disabled={sets.length === 0}
          aria-label="Actualiser les actualités"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#1c1c1e] text-[#a0a0a2] transition-colors duration-200 hover:bg-[#242428] hover:text-[#f5f5f5] active:scale-[0.96] disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 stroke-[1.75] transition-transform duration-300 ${
              isRefreshing ? "rotate-180" : ""
            }`}
          />
        </button>
      </div>

      {/* Borderless DataRow-aligned clickable news list */}
      <div className="flex flex-1 flex-col justify-center gap-1">
        {activeNews.length === 0 ? (
          <p className="py-6 text-center text-[13px] text-[#8e8e92]">
            Aucune actualité disponible pour le moment.
          </p>
        ) : (
        activeNews.map((item) => (
          <a
            key={item.id}
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            className="group -mx-2.5 flex items-center justify-between gap-3 rounded-[12px] px-2.5 py-2.5 transition-colors duration-150 hover:bg-[#1c1c1e]"
          >
            {/* Left: Media logo (raw variant, matching Abonnements) + Title & Source/Date */}
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <div
                aria-hidden="true"
                className="flex h-9 w-7 shrink-0 items-center justify-center"
              >
                <MediaBrandIcon source={item.source} />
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
