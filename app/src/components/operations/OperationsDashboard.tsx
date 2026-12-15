"use client";

import { useEffect, useState } from "react";
import { usePeriod } from "@/components/PeriodProvider";
import { useBankSync, useFinance } from "@/components/FinanceProvider";
import { useSettings } from "@/components/SettingsProvider";
import { CategoryKey } from "@/lib/categories";
import type { OperationItem } from "@/lib/financeTypes";
import { OperationsKpiGrid } from "./OperationsKpiGrid";
import { TopMerchantsCard } from "./TopMerchantsCard";
import { CategoryBreakdownCard } from "./CategoryBreakdownCard";
import {
  OperationsListCard,
  OperationTypeFilter,
} from "./OperationsListCard";
import { OperationEditPopover } from "./OperationEditPopover";

interface EditingTarget {
  id: string;
  anchorEl: HTMLElement;
}

function OperationsSkeleton() {
  return (
    <div
      className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start animate-pulse"
      aria-busy="true"
      aria-label="Chargement des opérations"
    >
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="flex flex-col justify-between gap-5 rounded-[18px] border border-[#2b2b2d] bg-[#121214] p-5 sm:p-6 sm:min-h-[218px] xl:min-h-[222px]"
            >
              <div className="flex items-center justify-between">
                <div className="h-4 w-24 rounded bg-[#1c1c1e]" />
                <div className="h-6 w-12 rounded-[5px] bg-[#1c1c1e]" />
              </div>
              <div className="space-y-2">
                <div className="h-9 w-32 rounded bg-[#1c1c1e]" />
                <div className="h-4 w-40 rounded bg-[#1c1c1e]" />
              </div>
              <div className="h-8 w-full rounded bg-[#1c1c1e]/70" />
            </div>
          ))}
        </div>

        <div className="rounded-[18px] border border-[#2b2b2d] bg-[#121214] p-5 sm:p-6">
          <div className="h-5 w-36 rounded bg-[#1c1c1e]" />
          <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="h-11 rounded-[10px] bg-[#1c1c1e]/70" />
            ))}
          </div>
        </div>

        <div className="rounded-[18px] border border-[#2b2b2d] bg-[#121214] p-5 sm:p-6">
          <div className="h-5 w-40 rounded bg-[#1c1c1e]" />
          <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="h-20 rounded-[14px] bg-[#1c1c1e]/70" />
            ))}
          </div>
        </div>
      </div>

      <div className="flex min-h-[460px] flex-col rounded-[18px] border border-[#2b2b2d] bg-[#121214] p-5 sm:p-6 lg:h-[calc(100dvh-7.5rem)]">
        <div className="h-5 w-28 rounded bg-[#1c1c1e]" />
        <div className="mt-4 h-9 w-full rounded-[8px] bg-[#1c1c1e]" />
        <div className="mt-5 flex-1 space-y-2.5">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div key={idx} className="h-12 w-full rounded-[12px] bg-[#1c1c1e]/70" />
          ))}
        </div>
      </div>
    </div>
  );
}

export function OperationsDashboard() {
  const { selectedMonth } = usePeriod();
  const { settings } = useSettings();
  const {
    isLoading,
    operations,
    previousOperations,
    operationsMeta,
    updateOperation,
  } = useFinance();
  const { isSyncingBank, connectBank } = useBankSync();

  const [selectedCategory, setSelectedCategory] =
    useState<CategoryKey | null>(null);
  const [typeFilter, setTypeFilter] = useState<OperationTypeFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [editingTarget, setEditingTarget] = useState<EditingTarget | null>(
    null
  );

  useEffect(() => {
    setEditingTarget(null);
  }, [selectedMonth, selectedCategory, typeFilter, searchQuery]);

  const editingOperation =
    editingTarget !== null
      ? operations.find((op) => op.id === editingTarget.id) ?? null
      : null;

  function handleToggleCategory(category: CategoryKey) {
    setSelectedCategory((prev) => (prev === category ? null : category));
  }

  function handleSelectOperation(op: OperationItem, anchorEl: HTMLElement) {
    setEditingTarget({ id: op.id, anchorEl });
  }

  if (isLoading) {
    return <OperationsSkeleton />;
  }

  return (
    <>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start">
        {/* Left column: KPI 2x2 + Top commerçants + Détail par catégorie */}
        <div className="flex flex-col gap-4">
          <OperationsKpiGrid
            monthKey={selectedMonth}
            operations={operations}
            meta={operationsMeta}
          />

          <TopMerchantsCard
            operations={operations}
            previousOperations={previousOperations}
            activeMerchantFilter={searchQuery}
            onSelectMerchant={setSearchQuery}
          />

          <CategoryBreakdownCard
            operations={operations}
            previousOperations={previousOperations}
            selectedCategory={selectedCategory}
            onToggleCategory={handleToggleCategory}
            onClearCategory={() => setSelectedCategory(null)}
          />
        </div>

        {/* Right column: Sticky operations list */}
        <OperationsListCard
          operations={operations}
          selectedCategory={selectedCategory}
          typeFilter={typeFilter}
          searchQuery={searchQuery}
          activeOperationId={editingTarget?.id ?? null}
          isBankConnected={settings.bankConnected}
          isSyncingBank={isSyncingBank}
          onConnectBank={() => void connectBank()}
          onSearchChange={setSearchQuery}
          onTypeFilterChange={setTypeFilter}
          onCategoryChange={setSelectedCategory}
          onResetAllFilters={() => {
            setSelectedCategory(null);
            setTypeFilter("all");
            setSearchQuery("");
          }}
          onSelectOperation={handleSelectOperation}
        />
      </div>

      <OperationEditPopover
        operation={editingOperation}
        anchorEl={editingTarget?.anchorEl ?? null}
        onClose={() => setEditingTarget(null)}
        onSave={updateOperation}
      />
    </>
  );
}
