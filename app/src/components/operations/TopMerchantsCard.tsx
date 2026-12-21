"use client";

import { useEffect, useMemo, useRef } from "react";
import { formatEuro } from "@/lib/format";
import { CATEGORIES, CategoryKey } from "@/lib/categories";
import type { OperationItem } from "@/lib/financeTypes";
import { DataRow } from "@/components/ui/DataRow";
import { TrendTriangle } from "@/components/ui/TrendTriangle";
import { CategoryBadgeIcon } from "@/components/home/BrandAndCategoryIcons";

interface TopMerchantsCardProps {
  operations: OperationItem[];
  previousOperations?: OperationItem[];
  activeMerchantFilter: string;
  onSelectMerchant: (merchant: string) => void;
}

interface MerchantSummary {
  merchant: string;
  count: number;
  total: number;
  categoryKey: CategoryKey;
  rank: number;
  rankDelta: number | null;
}

function buildMerchantRanking(operations: OperationItem[]) {
  const map = new Map<
    string,
    {
      merchant: string;
      count: number;
      total: number;
      categoryTotals: Partial<Record<CategoryKey, number>>;
    }
  >();

  for (const op of operations) {
    if (op.isExcluded || op.isCredit || op.amount >= 0) continue;
    const amt = Math.abs(op.amount);
    const existing = map.get(op.merchant);
    if (existing) {
      existing.count += 1;
      existing.total += amt;
      existing.categoryTotals[op.categoryKey] =
        (existing.categoryTotals[op.categoryKey] ?? 0) + amt;
    } else {
      map.set(op.merchant, {
        merchant: op.merchant,
        count: 1,
        total: amt,
        categoryTotals: { [op.categoryKey]: amt },
      });
    }
  }

  return Array.from(map.values())
    .map((entry) => {
      const dominantCategory =
        (
          Object.entries(entry.categoryTotals) as [CategoryKey, number][]
        ).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "shopping";

      return {
        merchant: entry.merchant,
        count: entry.count,
        total: entry.total,
        categoryKey: dominantCategory,
      };
    })
    .sort((a, b) => b.total - a.total);
}

export function TopMerchantsCard({
  operations,
  previousOperations,
  activeMerchantFilter,
  onSelectMerchant,
}: TopMerchantsCardProps) {
  const gridRef = useRef<HTMLDivElement>(null);

  const topMerchants = useMemo<MerchantSummary[]>(() => {
    const currentRanked = buildMerchantRanking(operations);
    const prevRankByMerchant = new Map<string, number>();

    if (previousOperations) {
      const prevRanked = buildMerchantRanking(previousOperations);
      prevRanked.forEach((entry, idx) => {
        prevRankByMerchant.set(entry.merchant, idx + 1);
      });
    }

    return currentRanked.slice(0, 6).map((entry, idx) => {
      const currentRank = idx + 1;
      const prevRank = prevRankByMerchant.get(entry.merchant);
      return {
        ...entry,
        rank: currentRank,
        rankDelta: prevRank !== undefined ? prevRank - currentRank : null,
      };
    });
  }, [operations, previousOperations]);

  const normalizedFilter = activeMerchantFilter.trim().toLowerCase();
  const hasActiveMerchant =
    normalizedFilter.length > 0 &&
    topMerchants.some((m) => m.merchant.toLowerCase() === normalizedFilter);

  useEffect(() => {
    if (!hasActiveMerchant) return;

    function handlePointerDown(event: MouseEvent | TouchEvent) {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (
        gridRef.current?.contains(target) ||
        target.closest("[data-operation-row]") ||
        target.closest("[data-operations-controls]") ||
        target.closest("[data-dropdown-menu]") ||
        target.closest('[role="dialog"]')
      ) {
        return;
      }
      onSelectMerchant("");
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !document.querySelector('[role="dialog"]')) {
        onSelectMerchant("");
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [hasActiveMerchant, onSelectMerchant]);

  return (
    <article
      aria-label="Top commerçants"
      className="flex flex-col gap-3.5 rounded-[18px] border border-line bg-surface p-5 sm:p-6"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[17px] font-semibold tracking-tight text-foreground">
          Top commerçants
        </h2>
        <span className="text-[12px] font-medium text-muted-foreground">
          {hasActiveMerchant ? (
            "Filtre actif"
          ) : (
            <>
              {/* Téléphone : les 3 premiers suffisent, la recherche couvre le reste */}
              <span className="sm:hidden">Top 3</span>
              <span className="hidden sm:inline">Top 6 · Cliquer pour filtrer</span>
            </>
          )}
        </span>
      </div>

      {topMerchants.length === 0 ? (
        <p className="py-4 text-[13px] text-subtle">
          Aucune dépense enregistrée ce mois-ci.
        </p>
      ) : (
        <div
          ref={gridRef}
          style={{
            ["--merchant-rows" as string]: Math.max(
              1,
              Math.ceil(topMerchants.length / 2)
            ),
          }}
          className="grid grid-cols-1 gap-x-7 gap-y-0.5 sm:grid-cols-2 sm:grid-flow-col sm:grid-rows-[repeat(var(--merchant-rows),minmax(0,1fr))]"
        >
          {topMerchants.map((item, idx) => {
            const catMeta = CATEGORIES[item.categoryKey];
            const isActive =
              normalizedFilter.length > 0 &&
              normalizedFilter === item.merchant.toLowerCase();
            const isDimmed = hasActiveMerchant && !isActive;

            const rankEvolution =
              item.rankDelta === null ? (
                <span className="text-[12px] font-medium text-positive">
                  Nouveau
                </span>
              ) : item.rankDelta > 0 ? (
                <span className="inline-flex items-center justify-end gap-1 text-[12px] font-medium text-positive tabular-nums">
                  <TrendTriangle direction="up" className="h-[7px] w-[7px]" />
                  <span>{item.rankDelta}</span>
                </span>
              ) : item.rankDelta < 0 ? (
                <span className="inline-flex items-center justify-end gap-1 text-[12px] font-medium text-negative tabular-nums">
                  <TrendTriangle direction="down" className="h-[7px] w-[7px]" />
                  <span>{Math.abs(item.rankDelta)}</span>
                </span>
              ) : (
                <span className="text-[12px] font-medium text-faint tabular-nums">
                  Stable
                </span>
              );

            return (
              <DataRow
                key={item.merchant}
                icon={
                  <CategoryBadgeIcon
                    categoryKey={item.categoryKey}
                    color={catMeta.color}
                  />
                }
                accentColor={catMeta.color}
                title={item.merchant}
                subtitle={`${item.count} ${
                  item.count > 1 ? "paiements" : "paiement"
                }`}
                rightPrimary={formatEuro(item.total, { decimals: 2 })}
                rightSecondary={rankEvolution}
                onClick={() =>
                  onSelectMerchant(isActive ? "" : item.merchant)
                }
                className={`py-2 ${idx >= 3 && !isActive ? "max-sm:hidden" : ""} ${
                  isActive
                    ? "bg-control hover:bg-control"
                    : isDimmed
                      ? "opacity-50"
                      : ""
                }`}
              />
            );
          })}
        </div>
      )}
    </article>
  );
}
