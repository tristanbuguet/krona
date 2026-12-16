"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, Search, X } from "lucide-react";
import { formatEuro } from "@/lib/format";
import {
  ALL_CATEGORY_KEYS,
  CATEGORIES,
  CategoryKey,
  isIncomeCategory,
} from "@/lib/categories";
import type { OperationItem } from "@/lib/financeTypes";
import { DataRow } from "@/components/ui/DataRow";
import {
  BoursoBankLogo,
  CategoryBadgeIcon,
} from "@/components/home/BrandAndCategoryIcons";
import { POPOVER_MOTION } from "@/lib/chartMotion";

export type OperationTypeFilter = "all" | "expenses" | "income";

interface OperationsListCardProps {
  operations: OperationItem[];
  selectedCategory: CategoryKey | null;
  typeFilter: OperationTypeFilter;
  searchQuery: string;
  activeOperationId?: string | null;
  isBankConnected?: boolean;
  bankSyncError?: string | null;
  onSearchChange: (value: string) => void;
  onTypeFilterChange: (type: OperationTypeFilter) => void;
  onCategoryChange: (category: CategoryKey | null) => void;
  onResetAllFilters: () => void;
  onSelectOperation: (operation: OperationItem, anchorEl: HTMLElement) => void;
  onListScroll?: () => void;
}

interface OperationDateGroup {
  dateIso: string;
  label: string;
  items: OperationItem[];
}

const TYPE_FILTER_OPTIONS: { key: OperationTypeFilter; label: string }[] = [
  { key: "all", label: "Tout" },
  { key: "expenses", label: "Dépenses" },
  { key: "income", label: "Revenus" },
];

export function OperationsListCard({
  operations,
  selectedCategory,
  typeFilter,
  searchQuery,
  activeOperationId = null,
  isBankConnected = true,
  bankSyncError = null,
  onSearchChange,
  onTypeFilterChange,
  onCategoryChange,
  onResetAllFilters,
  onSelectOperation,
  onListScroll,
}: OperationsListCardProps) {
  const [typeMenuOpen, setTypeMenuOpen] = useState(false);
  const [catMenuOpen, setCatMenuOpen] = useState(false);
  const typeMenuRef = useRef<HTMLDivElement>(null);
  const catMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      const target = e.target as Node;
      if (typeMenuRef.current && !typeMenuRef.current.contains(target)) {
        setTypeMenuOpen(false);
      }
      if (catMenuRef.current && !catMenuRef.current.contains(target)) {
        setCatMenuOpen(false);
      }
    }
    function handleEscape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setTypeMenuOpen(false);
        setCatMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, []);

  const filteredOperations = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return operations
      .filter((op) => {
        const isPositive = Boolean(op.isCredit || op.amount > 0);
        const isIncomeOp = isPositive && isIncomeCategory(op.categoryKey);
        if (typeFilter === "expenses" && (isIncomeOp || op.isExcluded)) return false;
        if (typeFilter === "income" && (!isIncomeOp || op.isExcluded)) return false;

        if (selectedCategory && op.categoryKey !== selectedCategory) {
          return false;
        }
        if (query.length > 0) {
          const catLabel =
            CATEGORIES[op.categoryKey]?.label.toLowerCase() ?? "";
          const merchantMatch = op.merchant.toLowerCase().includes(query);
          const catMatch = catLabel.includes(query);
          if (!merchantMatch && !catMatch) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => b.dateIso.localeCompare(a.dateIso));
  }, [operations, selectedCategory, typeFilter, searchQuery]);

  const filteredNetTotal = useMemo(() => {
    const totalCents = filteredOperations.reduce(
      (sum, op) => (op.isExcluded ? sum : sum + Math.round(op.amount * 100)),
      0
    );
    return totalCents / 100;
  }, [filteredOperations]);

  const groupedByDate = useMemo<OperationDateGroup[]>(() => {
    const groups: OperationDateGroup[] = [];
    const byKey = new Map<string, OperationDateGroup>();

    for (const op of filteredOperations) {
      const key = `${op.dateIso}::${op.dateGroupLabel}`;
      let group = byKey.get(key);
      if (!group) {
        group = {
          dateIso: op.dateIso,
          label: op.dateGroupLabel,
          items: [],
        };
        byKey.set(key, group);
        groups.push(group);
      }
      group.items.push(op);
    }

    return groups;
  }, [filteredOperations]);

  const selectedTypeLabel =
    TYPE_FILTER_OPTIONS.find((opt) => opt.key === typeFilter)?.label ?? "Tout";
  const activeCategoryMeta = selectedCategory
    ? CATEGORIES[selectedCategory]
    : null;
  const hasFilters =
    selectedCategory !== null ||
    searchQuery.trim().length > 0 ||
    typeFilter !== "all";

  return (
    <section
      aria-label="Liste des opérations"
      className="flex flex-col overflow-hidden rounded-[18px] border border-line bg-surface min-h-[460px] lg:sticky lg:top-6 lg:h-[calc(100dvh-7.5rem)]"
    >
      {/* Header */}
      <div className="shrink-0 border-b border-white/[0.06] p-5 sm:p-6 pb-4">
        <h2 className="text-[17px] font-semibold tracking-tight text-foreground">
          Opérations
        </h2>

        {/* Search bar + Type & Category dropdowns */}
        <div
          data-operations-controls="true"
          className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center"
        >
          <div className="flex flex-1 min-w-0 items-center gap-2.5 rounded-[8px] border border-line bg-[#161618] px-3 py-2 transition-colors duration-150 focus-within:border-[#424247]">
            <Search
              className="h-4 w-4 shrink-0 text-subtle stroke-[1.75]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Rechercher..."
              aria-label="Rechercher une opération"
              className="w-full bg-transparent text-[13px] text-foreground placeholder:text-[#71717a] focus:outline-none"
            />
            {searchQuery.length > 0 && (
              <button
                type="button"
                onClick={() => onSearchChange("")}
                aria-label="Effacer la recherche"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-subtle transition-colors hover:bg-control hover:text-foreground cursor-pointer"
              >
                <X className="h-3.5 w-3.5 stroke-[1.75]" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Type dropdown */}
            <div className="relative" ref={typeMenuRef}>
              <button
                type="button"
                onClick={() => {
                  setTypeMenuOpen((prev) => !prev);
                  setCatMenuOpen(false);
                }}
                aria-expanded={typeMenuOpen}
                aria-label="Filtrer par type d'opération"
                className="flex items-center gap-2 rounded-[8px] bg-control px-3 py-2 text-[13px] font-medium text-[#f4f4f4] transition-colors duration-200 hover:bg-control-hover active:scale-[0.98] cursor-pointer whitespace-nowrap"
              >
                <span>{selectedTypeLabel}</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 text-muted-foreground stroke-[1.75] transition-transform duration-200 ${
                    typeMenuOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              <AnimatePresence>
                {typeMenuOpen && (
                  <motion.div
                    {...POPOVER_MOTION}
                    style={{ transformOrigin: "top right" }}
                    className="absolute left-0 sm:left-auto sm:right-0 z-30 mt-2 w-40 rounded-[10px] border border-[#363639] bg-surface-raised p-1 shadow-xl"
                  >
                    {TYPE_FILTER_OPTIONS.map((opt) => {
                      const isSelected = opt.key === typeFilter;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => {
                            onTypeFilterChange(opt.key);
                            setTypeMenuOpen(false);
                          }}
                          className={`flex w-full items-center justify-between rounded-[7px] px-3 py-2 text-left text-[13px] transition-colors duration-150 cursor-pointer ${
                            isSelected
                              ? "bg-control font-medium text-foreground"
                              : "text-muted-foreground hover:bg-control hover:text-foreground"
                          }`}
                        >
                          <span>{opt.label}</span>
                          {isSelected && (
                            <span className="h-1.5 w-1.5 rounded-full bg-positive" />
                          )}
                        </button>
                      );
                    })}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Category dropdown */}
            <div className="relative" ref={catMenuRef}>
              <button
                type="button"
                onClick={() => {
                  setCatMenuOpen((prev) => !prev);
                  setTypeMenuOpen(false);
                }}
                aria-expanded={catMenuOpen}
                aria-label="Filtrer par catégorie"
                className="flex items-center gap-2 rounded-[8px] bg-control px-3 py-2 text-[13px] font-medium text-[#f4f4f4] transition-colors duration-200 hover:bg-control-hover active:scale-[0.98] cursor-pointer whitespace-nowrap"
              >
                {activeCategoryMeta && (
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: activeCategoryMeta.color }}
                  />
                )}
                <span>
                  {activeCategoryMeta
                    ? activeCategoryMeta.label
                    : "Toutes catégories"}
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 text-muted-foreground stroke-[1.75] transition-transform duration-200 ${
                    catMenuOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              <AnimatePresence>
                {catMenuOpen && (
                  <motion.div
                    {...POPOVER_MOTION}
                    style={{ transformOrigin: "top right" }}
                    className="absolute right-0 z-30 mt-2 w-48 rounded-[10px] border border-[#363639] bg-surface-raised p-1 shadow-xl"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onCategoryChange(null);
                        setCatMenuOpen(false);
                      }}
                      className={`flex w-full items-center justify-between rounded-[7px] px-3 py-2 text-left text-[13px] transition-colors duration-150 cursor-pointer ${
                        selectedCategory === null
                          ? "bg-control font-medium text-foreground"
                          : "text-muted-foreground hover:bg-control hover:text-foreground"
                      }`}
                    >
                      <span>Toutes catégories</span>
                      {selectedCategory === null && (
                        <span className="h-1.5 w-1.5 rounded-full bg-positive" />
                      )}
                    </button>

                    {ALL_CATEGORY_KEYS.map((key) => {
                      const meta = CATEGORIES[key];
                      const isSelected = selectedCategory === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => {
                            onCategoryChange(key);
                            setCatMenuOpen(false);
                          }}
                          className={`flex w-full items-center justify-between rounded-[7px] px-3 py-2 text-left text-[13px] transition-colors duration-150 cursor-pointer ${
                            isSelected
                              ? "bg-control font-medium text-foreground"
                              : "text-muted-foreground hover:bg-control hover:text-foreground"
                          }`}
                        >
                          <span className="flex items-center gap-2 truncate">
                            <span
                              aria-hidden="true"
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{ backgroundColor: meta.color }}
                            />
                            <span className="truncate">{meta.label}</span>
                          </span>
                          {isSelected && (
                            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-positive" />
                          )}
                        </button>
                      );
                    })}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>
      </div>

      {/* Scrollable operations grouped by date */}
      <div
        onScroll={() => onListScroll?.()}
        className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-6 pb-5 pt-4 no-scrollbar"
      >
        {groupedByDate.length === 0 ? (
          <div className="flex h-full min-h-[240px] flex-col items-center justify-center gap-3 px-4 text-center">
            {!isBankConnected && operations.length === 0 ? (
              <>
                <span
                  aria-hidden="true"
                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#262629] bg-[#1b1b1e] text-foreground"
                >
                  <BoursoBankLogo className="h-4 w-4" />
                </span>
                <div className="space-y-1">
                  <p className="text-[14px] font-medium text-foreground">
                    Aucun compte bancaire connecté
                  </p>
                  <p className="text-[12.5px] text-subtle">
                    Connectez BoursoBank pour importer et catégoriser vos opérations.
                  </p>
                  {bankSyncError && (
                    <p role="alert" className="text-[12px] text-[#ffb085]">
                      {bankSyncError}
                    </p>
                  )}
                </div>
              </>
            ) : operations.length === 0 ? (
              <p className="text-[14px] text-muted-foreground">
                Aucune opération enregistrée ce mois-ci.
              </p>
            ) : (
              <>
                <p className="text-[14px] text-muted-foreground">
                  Aucune opération ne correspond à ces critères.
                </p>
                {hasFilters && (
                  <button
                    type="button"
                    onClick={onResetAllFilters}
                    className="rounded-[8px] bg-control px-3.5 py-1.5 text-[12px] font-medium text-foreground transition-colors duration-150 hover:bg-control-hover active:scale-[0.98] cursor-pointer"
                  >
                    Réinitialiser les filtres
                  </button>
                )}
              </>
            )}
          </div>
        ) : (
          <div className="flex flex-col">
            {groupedByDate.map((group, groupIdx) => (
              <div
                key={`${group.dateIso}-${group.label}`}
                className={groupIdx === 0 ? "" : "mt-5"}
              >
                <h3 className="mb-1 text-[12px] font-medium text-subtle tabular-nums">
                  {group.label}
                </h3>
                <div className="flex flex-col gap-0.5">
                  {group.items.map((op) => {
                    const catMeta = CATEGORIES[op.categoryKey];
                    const isPositive = Boolean(op.isCredit || op.amount > 0);
                    const isActive = activeOperationId === op.id;
                    return (
                      <DataRow
                        key={op.id}
                        dataOperationRow={op.id}
                        icon={
                          <CategoryBadgeIcon
                            categoryKey={op.categoryKey}
                            color={catMeta.color}
                          />
                        }
                        accentColor={catMeta.color}
                        title={op.merchant}
                        subtitle={
                          op.isExcluded
                            ? `${catMeta.label} · Exclu`
                            : op.needsReview
                              ? op.refundSuggestion
                                ? "À classer · remboursement probable"
                                : "À classer · non compté"
                              : catMeta.label
                        }
                        rightPrimary={formatEuro(op.amount, {
                          decimals: 2,
                          signed: true,
                        })}
                        rightPrimaryClassName={
                          op.isExcluded || op.needsReview
                            ? "text-subtle"
                            : isPositive
                              ? "text-positive"
                              : "text-foreground"
                        }
                        className={
                          isActive
                            ? "bg-control hover:bg-control"
                            : op.isExcluded
                              ? "opacity-60"
                              : ""
                        }
                        onClick={(e) => onSelectOperation(op, e.currentTarget)}
                      />
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Fixed discreet footer summary bar */}
      <div className="shrink-0 flex items-center justify-between gap-3 border-t border-white/[0.06] bg-surface px-5 sm:px-6 py-3.5">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-[12px] font-medium text-muted-foreground tabular-nums">
            {filteredOperations.length}{" "}
            {filteredOperations.length > 1 ? "opérations" : "opération"}
          </span>
          {hasFilters && (
            <button
              type="button"
              onClick={onResetAllFilters}
              className="text-[12px] font-medium text-subtle underline decoration-[#52525b] underline-offset-2 transition-colors hover:text-foreground cursor-pointer"
            >
              Réinitialiser
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0 tabular-nums">
          <span className="text-[12px] text-subtle">Total</span>
          <span
            className={`text-[14px] font-medium ${
              filteredNetTotal > 0 ? "text-positive" : "text-foreground"
            }`}
          >
            {formatEuro(filteredNetTotal, { decimals: 2, signed: true })}
          </span>
        </div>
      </div>
    </section>
  );
}
