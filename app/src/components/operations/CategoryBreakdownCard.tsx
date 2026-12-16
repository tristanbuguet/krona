"use client";

import { useEffect, useMemo, useRef } from "react";
import { formatEuro, roundPercentagesTo100 } from "@/lib/format";
import {
  CATEGORIES,
  CategoryKey,
  EXPENSE_CATEGORY_KEYS,
} from "@/lib/categories";
import type { OperationItem } from "@/lib/financeTypes";
import { spendingDelta } from "@/lib/cashflowRules";
import { CategoryBadgeIcon } from "@/components/home/BrandAndCategoryIcons";
import { MiniProgressRing } from "@/components/ui/MiniProgressRing";
import { TrendTriangle } from "@/components/ui/TrendTriangle";

interface CategoryBreakdownCardProps {
  operations: OperationItem[];
  previousOperations?: OperationItem[];
  selectedCategory: CategoryKey | null;
  onToggleCategory: (category: CategoryKey) => void;
  onClearCategory?: () => void;
}

interface CategoryBreakdownRow {
  key: CategoryKey;
  label: string;
  color: string;
  spent: number;
  count: number;
  sharePct: number;
  deltaPct: number | null;
}

function sumByExpenseCategory(operations: OperationItem[]) {
  const totals = new Map<CategoryKey, { spent: number; count: number }>();
  for (const key of EXPENSE_CATEGORY_KEYS) {
    totals.set(key, { spent: 0, count: 0 });
  }
  for (const op of operations) {
    if (op.isExcluded) continue;
    // Avoirs et remboursements réduisent leur catégorie ; crédits « Autre » neutres.
    const delta = spendingDelta(op.amount, op.categoryKey);
    if (delta === 0) continue;
    const prev = totals.get(op.categoryKey) ?? { spent: 0, count: 0 };
    totals.set(op.categoryKey, {
      spent: prev.spent + delta,
      count: prev.count + 1,
    });
  }

  // Total = somme des catégories bornées à 0 : cohérent avec le moteur (aggregateCashflow).
  let grandTotal = 0;
  for (const [key, val] of totals.entries()) {
    const spent = Math.round(Math.max(0, val.spent) * 100) / 100;
    grandTotal += spent;
    totals.set(key, { spent, count: val.count });
  }

  return {
    totals,
    grandTotal: Math.round(grandTotal * 100) / 100,
  };
}

export function CategoryBreakdownCard({
  operations,
  previousOperations,
  selectedCategory,
  onToggleCategory,
  onClearCategory,
}: CategoryBreakdownCardProps) {
  const gridRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!selectedCategory) return;

    const clearSelection = () => {
      if (onClearCategory) {
        onClearCategory();
      } else {
        onToggleCategory(selectedCategory);
      }
    };

    function handlePointerDown(event: MouseEvent | TouchEvent) {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (
        gridRef.current?.contains(target) ||
        target.closest("[data-operation-row]") ||
        target.closest("[data-operations-controls]") ||
        target.closest('[role="dialog"]')
      ) {
        return;
      }
      clearSelection();
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !document.querySelector('[role="dialog"]')) {
        clearSelection();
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
  }, [selectedCategory, onClearCategory, onToggleCategory]);

  const rows = useMemo<CategoryBreakdownRow[]>(() => {
    const { totals } = sumByExpenseCategory(operations);
    const prevTotals = previousOperations
      ? sumByExpenseCategory(previousOperations).totals
      : null;

    const activeEntries = Array.from(totals.entries())
      .filter(([, val]) => val.count > 0 && val.spent > 0)
      .sort((a, b) => b[1].spent - a[1].spent);

    const sharePcts = roundPercentagesTo100(
      activeEntries.map(([, val]) => val.spent),
      0
    );

    return activeEntries.map(([key, val], idx) => {
      const meta = CATEGORIES[key];
      const prevSpent = prevTotals ? prevTotals.get(key)?.spent ?? 0 : 0;
      const deltaPct =
        prevSpent > 0
          ? Math.round(((val.spent - prevSpent) / prevSpent) * 100)
          : null;

      return {
        key,
        label: meta.label,
        color: meta.color,
        spent: val.spent,
        count: val.count,
        sharePct: sharePcts[idx] ?? 0,
        deltaPct,
      };
    });
  }, [operations, previousOperations]);

  return (
    <article
      aria-label="Détail par catégorie"
      className="flex flex-col gap-3 rounded-[18px] border border-[#2b2b2d] bg-[#121214] p-5 sm:p-6"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[17px] font-semibold tracking-tight text-[#f5f5f5]">
          Détail par catégorie
        </h2>
        <span className="text-[12px] font-medium text-[#a0a0a2]">
          {selectedCategory ? "Filtre actif" : "Cliquer pour filtrer"}
        </span>
      </div>

      {rows.length === 0 ? (
        <p className="py-4 text-[13px] text-[#8e8e92]">
          Aucune catégorie de dépense ce mois-ci.
        </p>
      ) : (
        <div
          ref={gridRef}
          style={{
            ["--cat-rows" as string]: Math.max(1, Math.ceil(rows.length / 2)),
          }}
          className="grid grid-cols-1 gap-2 sm:grid-cols-2 sm:grid-flow-col sm:grid-rows-[repeat(var(--cat-rows),minmax(0,1fr))]"
        >
          {rows.map((cat) => {
            const isSelected = selectedCategory === cat.key;
            const isDimmed = selectedCategory !== null && !isSelected;

            return (
              <button
                key={cat.key}
                type="button"
                onClick={() => onToggleCategory(cat.key)}
                aria-pressed={isSelected}
                className={`flex flex-col justify-between gap-2 rounded-[14px] p-3 text-left transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.985] cursor-pointer ${
                  isSelected
                    ? "bg-[#1d1d22]"
                    : isDimmed
                      ? "bg-[#17171a] opacity-50"
                      : "bg-[#17171a]"
                }`}
              >
                {/* Top: Category icon + name + count on left, share % + ring on right */}
                <div className="flex w-full items-start justify-between gap-2.5 min-w-0">
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <div
                      aria-hidden="true"
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#262629] bg-[#1b1b1e]"
                    >
                      <CategoryBadgeIcon
                        categoryKey={cat.key}
                        color={cat.color}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13.5px] font-medium leading-tight text-[#f5f5f5]">
                        {cat.label}
                      </p>
                      <p className="mt-0.5 truncate text-[11.5px] leading-tight text-[#8e8e92] tabular-nums">
                        {cat.count} {cat.count > 1 ? "opérations" : "opération"}
                      </p>
                    </div>
                  </div>

                  <span
                    className={`flex shrink-0 items-center gap-1.5 text-[12px] font-medium tabular-nums ${
                      isSelected ? "text-[#d4d4d8]" : "text-[#8e8e92]"
                    }`}
                  >
                    <span>{cat.sharePct} %</span>
                    <MiniProgressRing
                      percentage={cat.sharePct}
                      color={cat.color}
                      size={13}
                    />
                  </span>
                </div>

                {/* Bottom: Amount on left, month-over-month triangle evolution on right */}
                <div className="flex items-baseline justify-between gap-2">
                  <p className="font-serif text-[19px] font-semibold leading-none tracking-tight text-[#f5f5f5] tabular-nums">
                    {formatEuro(cat.spent, { decimals: 2 })}
                  </p>

                  {cat.deltaPct !== null && (
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 text-[12px] font-medium leading-none tabular-nums ${
                        cat.deltaPct > 0
                          ? "text-[#ff6908]"
                          : cat.deltaPct < 0
                            ? "text-[#02d05c]"
                            : "text-[#8e8e92]"
                      }`}
                    >
                      {cat.deltaPct !== 0 && (
                        <TrendTriangle
                          direction={cat.deltaPct > 0 ? "up" : "down"}
                        />
                      )}
                      <span>{Math.abs(cat.deltaPct)} %</span>
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </article>
  );
}
