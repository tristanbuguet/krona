"use client";

import { KPI_ROW_CLASS } from "@/lib/responsive";
import {
  CARD_MIN_H,
  SkeletonReveal,
  SkeletonBlock,
  SkeletonCard,
  SkeletonKpiCard,
  SkeletonLineCard,
  SkeletonListCard,
  SkeletonPulse,
} from "@/components/ui/Skeleton";
import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { usePeriod } from "@/components/PeriodProvider";
import { useBankSync, useFinance } from "@/components/FinanceProvider";
import { CategoryKey } from "@/lib/categories";
import { findMatchingMerchantTransactionIds } from "@/lib/categorization";
import type { MonthKey, OperationItem } from "@/lib/financeTypes";
import { parseOperationsParams } from "@/lib/operationsLink";
import { OperationsKpiGrid } from "./OperationsKpiGrid";
import { TopMerchantsCard } from "./TopMerchantsCard";
import { SpendingPaceCard } from "./SpendingPaceCard";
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
    <SkeletonPulse
      label="Chargement des opérations"
      className="grid grid-cols-1 gap-4 xl:grid-cols-2 xl:items-start"
    >
      <div className="flex flex-col gap-4">
        <div className={KPI_ROW_CLASS}>
          {Array.from({ length: 4 }).map((_, idx) => (
            <SkeletonKpiCard key={idx} />
          ))}
        </div>
        <SkeletonLineCard minH={CARD_MIN_H.pace} withControl={false} />
        <SkeletonListCard rows={6} columns={2} minH={CARD_MIN_H.merchants} />
        <SkeletonListCard rows={6} columns={2} minH={CARD_MIN_H.categories} />
      </div>

      <SkeletonCard className="min-h-[460px] gap-4 p-5 sm:p-6 xl:h-[calc(100dvh-7.5rem)]">
        <SkeletonBlock className="h-5 w-28" />
        <div className="flex gap-2">
          <SkeletonBlock className="h-9 flex-1 rounded-[8px]" />
          <SkeletonBlock className="h-9 w-16 rounded-[8px]" />
          <SkeletonBlock className="h-9 w-36 rounded-[8px]" />
        </div>
        <div className="flex-1 space-y-4 pt-2">
          {Array.from({ length: 9 }).map((_, idx) => (
            <div key={idx} className="flex items-center gap-3">
              <SkeletonBlock className="h-9 w-9 shrink-0 rounded-[8px] bg-control/80" />
              <div className="flex-1 space-y-1.5">
                <SkeletonBlock className="h-3.5 w-2/5" />
                <SkeletonBlock className="h-3 w-1/4 bg-control/60" />
              </div>
              <SkeletonBlock className="h-4 w-16" />
            </div>
          ))}
        </div>
      </SkeletonCard>
    </SkeletonPulse>
  );
}

export function OperationsDashboard() {
  const { selectedMonth, setSelectedMonth } = usePeriod();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const {
    isLoading,
    isLiveBankData,
    isDemoMode,
    transactions,
    operations,
    previousOperations,
    operationsMeta,
    updateOperation,
  } = useFinance();
  const { bankSyncError } = useBankSync();

  const [selectedCategory, setSelectedCategory] =
    useState<CategoryKey | null>(null);
  const [typeFilter, setTypeFilter] = useState<OperationTypeFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [editingTarget, setEditingTarget] = useState<EditingTarget | null>(
    null
  );

  // Opération à ouvrir depuis un lien (?op=), dès qu'elle est affichée.
  const [pendingOpId, setPendingOpId] = useState<string | null>(null);

  useEffect(() => {
    setEditingTarget(null);
  }, [selectedMonth, selectedCategory, typeFilter, searchQuery]);

  // Liens précis : ?category=, ?merchant=, ?op=, ?filter=. Appliqués une fois, puis retirés de l'URL.
  const searchKey = searchParams.toString();
  useEffect(() => {
    const parsed = parseOperationsParams(new URLSearchParams(searchKey));
    if (!parsed.hasAny) return;
    setSelectedCategory(parsed.category);
    setSearchQuery(parsed.merchant ?? "");
    setTypeFilter(parsed.filter ?? "all");
    setPendingOpId(parsed.op);
    router.replace(pathname, { scroll: false });
  }, [searchKey, router, pathname]);

  // L'opération demandée peut appartenir à un autre mois : on bascule la période.
  useEffect(() => {
    if (!pendingOpId || isLoading) return;
    if (operations.some((op) => op.id === pendingOpId)) return;
    const tx = transactions.find((item) => item.id === pendingOpId);
    const month = (tx?.month || tx?.date?.slice(0, 7)) as MonthKey | undefined;
    if (month && month !== selectedMonth) {
      setSelectedMonth(month);
    } else {
      setPendingOpId(null);
    }
  }, [pendingOpId, isLoading, operations, transactions, selectedMonth, setSelectedMonth]);

  // Défile jusqu'à la ligne et ouvre l'édition (après le reset de l'effet ci-dessus).
  useEffect(() => {
    if (!pendingOpId || isLoading) return;
    if (!operations.some((op) => op.id === pendingOpId)) return;
    const frame = requestAnimationFrame(() => {
      const row = document.querySelector<HTMLElement>(
        `[data-operation-row="${CSS.escape(pendingOpId)}"]`
      );
      if (row) {
        row.scrollIntoView({ block: "center" });
        setEditingTarget({ id: pendingOpId, anchorEl: row });
      }
      setPendingOpId(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [pendingOpId, isLoading, operations]);

  const editingOperation =
    editingTarget !== null
      ? operations.find((op) => op.id === editingTarget.id) ?? null
      : null;

  const similarOperationCount = useMemo(() => {
    if (!editingOperation) return 0;
    const targetTx = transactions.find((tx) => tx.id === editingOperation.id);
    if (!targetTx) return 0;
    const matched = findMatchingMerchantTransactionIds(targetTx, transactions);
    return Math.max(0, matched.length - 1);
  }, [editingOperation, transactions]);

  // Téléphone et tablette : la liste est sous les cartes d'analyse. Choisir un commerçant ou
  // une catégorie y descend directement, pour voir les opérations filtrées.
  function revealListOnSmallScreens() {
    if (!window.matchMedia("(max-width: 1023px)").matches) return;
    requestAnimationFrame(() => {
      document
        .getElementById("operations-list")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  function handleToggleCategory(category: CategoryKey) {
    const isSelecting = selectedCategory !== category;
    setSelectedCategory(isSelecting ? category : null);
    if (isSelecting) revealListOnSmallScreens();
  }

  function handleSelectMerchant(merchant: string) {
    setSearchQuery(merchant);
    if (merchant) revealListOnSmallScreens();
  }

  function handleSelectOperation(op: OperationItem, anchorEl: HTMLElement) {
    setEditingTarget({ id: op.id, anchorEl });
  }

  // Même racine pendant et après le chargement : SkeletonReveal enchaîne skeleton et contenu.
  if (isLoading) {
    return (
      <>
        <SkeletonReveal loading skeleton={<OperationsSkeleton />} />
      </>
    );
  }

  return (
    <>
      <SkeletonReveal
        loading={false}
        skeleton={<OperationsSkeleton />}
        className="grid grid-cols-1 gap-4 xl:grid-cols-2 xl:items-start"
      >
        {/* Left column: KPI 2x2 + Top commerçants + Détail par catégorie */}
        <div className="flex flex-col gap-4">
          <OperationsKpiGrid
            monthKey={selectedMonth}
            operations={operations}
            meta={operationsMeta}
          />

          <SpendingPaceCard meta={operationsMeta} />

          <TopMerchantsCard
            operations={operations}
            previousOperations={previousOperations}
            activeMerchantFilter={searchQuery}
            onSelectMerchant={handleSelectMerchant}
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
          isBankConnected={isLiveBankData || isDemoMode}
          bankSyncError={bankSyncError}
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
      </SkeletonReveal>

      <OperationEditPopover
        operation={editingOperation}
        anchorEl={editingTarget?.anchorEl ?? null}
        similarCount={similarOperationCount}
        onClose={() => setEditingTarget(null)}
        onSave={updateOperation}
      />
    </>
  );
}
