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
        target.closest("[data-dropdown-menu]") ||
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
      className="flex flex-col gap-3 rounded-[18px] border border-line bg-surface p-5 sm:p-6"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[17px] font-semibold tracking-tight text-foreground">
          Détail par catégorie
        </h2>
        <span className="text-[12px] font-medium text-muted-foreground">
          {selectedCategory ? (
            "Filtre actif"
          ) : (
            <>
              Variation à date<span className="hidden sm:inline"> · Cliquer pour filtrer</span>
            </>
          )}
        </span>
      </div>

      {rows.length === 0 ? (
        <p className="py-4 text-[13px] text-subtle">
          Aucune catégorie de dépense ce mois-ci.
        </p>
      ) : (
        <div
          ref={gridRef}
          style={{
            ["--cat-rows" as string]: Math.max(1, Math.ceil(rows.length / 2)),
          }}
          className="grid grid-cols-1 gap-x-7 gap-y-0.5 sm:grid-cols-2 sm:grid-flow-col sm:grid-rows-[repeat(var(--cat-rows),minmax(0,1fr))]"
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
                aria-label={`${cat.label} : ${formatEuro(cat.spent, { decimals: 2 })}, ${cat.sharePct} % des dépenses`}
                className={`-mx-2.5 flex items-center gap-3 rounded-[12px] px-2.5 py-2 text-left transition-colors duration-150 ease-out hover:bg-control active:scale-[0.99] cursor-pointer ${
                  isSelected ? "bg-control" : isDimmed ? "opacity-50" : ""
                }`}
              >
                <div
                  aria-hidden="true"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] bg-control"
                >
                  <CategoryBadgeIcon categoryKey={cat.key} color={cat.color} />
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="truncate text-[14px] font-medium text-foreground">
                      {cat.label}
                    </p>
                    <p className="shrink-0 text-[14px] font-medium text-foreground tabular-nums">
                      {formatEuro(cat.spent, { decimals: 2 })}
                    </p>
                  </div>

                  {/* Part des dépenses : fine barre sous le nom */}
                  <div aria-hidden="true" className="mt-1.5 h-[3px] w-full overflow-hidden rounded-full bg-control">
                    <div
                      style={{ width: `${Math.max(2, cat.sharePct)}%`, backgroundColor: cat.color }}
                      className="h-full rounded-full transition-[width] duration-300 ease-out"
                    />
                  </div>

                  <div className="mt-1 flex items-center justify-between gap-2 text-[12px] tabular-nums">
                    <span className="truncate text-subtle">
                      {cat.count} {cat.count > 1 ? "opérations" : "opération"} · {cat.sharePct} %
                    </span>
                    {cat.deltaPct !== null && (
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 font-medium ${
                          cat.deltaPct > 0
                            ? "text-negative"
                            : cat.deltaPct < 0
                              ? "text-positive"
                              : "text-subtle"
                        }`}
                      >
                        {cat.deltaPct !== 0 && (
                          <TrendTriangle
                            direction={cat.deltaPct > 0 ? "up" : "down"}
                            className="h-[7px] w-[7px]"
                          />
                        )}
                        <span>{Math.abs(cat.deltaPct)} %</span>
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </article>
  );
}
