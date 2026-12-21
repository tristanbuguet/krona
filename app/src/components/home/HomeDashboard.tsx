"use client";

import { KPI_ROW_CLASS } from "@/lib/responsive";
import { useFinance } from "@/components/FinanceProvider";
import { KpiCardsRow } from "./KpiCardsRow";
import { CashflowCard } from "./CashflowCard";
import { TopCategoriesCard } from "./TopCategoriesCard";
import { BottomWidgetsRow } from "./BottomWidgetsRow";
import {
  CARD_MIN_H,
  SkeletonReveal,
  SkeletonBarsCard,
  SkeletonBlock,
  SkeletonCard,
  SkeletonKpiCard,
  SkeletonListCard,
  SkeletonPulse,
} from "@/components/ui/Skeleton";

function HomeSkeleton() {
  return (
    <SkeletonPulse label="Chargement du tableau de bord" className="flex flex-col gap-4">
      <div className={`${KPI_ROW_CLASS} xl:grid-cols-4`}>
        {Array.from({ length: 4 }).map((_, idx) => (
          <SkeletonKpiCard key={idx} />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <SkeletonBarsCard bars={6} />
        <SkeletonBarsCard bars={4} />
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <SkeletonListCard rows={4} />
        <SkeletonListCard rows={4} />
        <SkeletonLineCardCompact />
      </div>
    </SkeletonPulse>
  );
}

function SkeletonLineCardCompact() {
  return (
    <SkeletonCard className={`gap-4 p-5 sm:p-6 ${CARD_MIN_H.widget}`}>
      <div className="flex items-center justify-between">
        <SkeletonBlock className="h-5 w-32" />
        <SkeletonBlock className="h-8 w-28 rounded-[8px]" />
      </div>
      <SkeletonBlock className="h-9 w-32" />
      <SkeletonBlock className="flex-1 w-full rounded-[12px] bg-control/50" />
    </SkeletonCard>
  );
}

export function HomeDashboard() {
  const { homeData, isLoading } = useFinance();

  // Même racine pendant et après le chargement : SkeletonReveal enchaîne skeleton et contenu.
  if (isLoading) {
    return <SkeletonReveal loading skeleton={<HomeSkeleton />} />;
  }

  return (
    <SkeletonReveal loading={false} skeleton={<HomeSkeleton />} className="flex flex-col gap-4">
      {/* 4 KPI Cards */}
      <KpiCardsRow data={homeData} />

      {/* 2 Large Middle Panels: Cashflow + Principales catégories */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <CashflowCard data={homeData} />
        <TopCategoriesCard data={homeData} />
      </div>

      {/* 3 Bottom Widgets: Abonnements, Dernières opérations, Investissement */}
      <BottomWidgetsRow data={homeData} />
    </SkeletonReveal>
  );
}
