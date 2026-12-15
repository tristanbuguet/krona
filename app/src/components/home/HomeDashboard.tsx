"use client";

import { useFinance } from "@/components/FinanceProvider";
import { KpiCardsRow } from "./KpiCardsRow";
import { CashflowCard } from "./CashflowCard";
import { TopCategoriesCard } from "./TopCategoriesCard";
import { BottomWidgetsRow } from "./BottomWidgetsRow";

function HomeSkeleton() {
  return (
    <div className="flex flex-col gap-4 animate-pulse" aria-busy="true" aria-label="Chargement du tableau de bord">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div
            key={idx}
            className="flex flex-col justify-between gap-5 rounded-[18px] border border-[#2b2b2d] bg-[#121214] p-5 sm:p-6 sm:min-h-[218px] xl:min-h-[222px]"
          >
            <div className="flex items-center justify-between">
              <div className="h-4 w-28 rounded bg-[#1c1c1e]" />
              <div className="h-6 w-14 rounded-[5px] bg-[#1c1c1e]" />
            </div>
            <div className="space-y-2">
              <div className="h-9 w-36 rounded bg-[#1c1c1e]" />
              <div className="h-4 w-44 rounded bg-[#1c1c1e]" />
            </div>
            <div className="h-8 w-full rounded bg-[#1c1c1e]/70" />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {Array.from({ length: 2 }).map((_, idx) => (
          <div
            key={idx}
            className="flex min-h-[360px] flex-col justify-between gap-5 rounded-[18px] border border-[#2b2b2d] bg-[#121214] p-6 sm:p-7"
          >
            <div className="flex items-center justify-between">
              <div className="space-y-2">
                <div className="h-5 w-40 rounded bg-[#1c1c1e]" />
                <div className="h-4 w-56 rounded bg-[#1c1c1e]" />
              </div>
              <div className="h-8 w-28 rounded-[8px] bg-[#1c1c1e]" />
            </div>
            <div className="h-52 w-full rounded-[12px] bg-[#1c1c1e]/60" />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {Array.from({ length: 3 }).map((_, idx) => (
          <div
            key={idx}
            className="flex min-h-[270px] flex-col gap-4 rounded-[18px] border border-[#2b2b2d] bg-[#121214] p-5 sm:p-6"
          >
            <div className="flex items-center justify-between">
              <div className="h-5 w-32 rounded bg-[#1c1c1e]" />
              <div className="h-4 w-16 rounded bg-[#1c1c1e]" />
            </div>
            <div className="flex-1 space-y-2.5 pt-2">
              <div className="h-10 w-full rounded-[10px] bg-[#1c1c1e]/70" />
              <div className="h-10 w-full rounded-[10px] bg-[#1c1c1e]/70" />
              <div className="h-10 w-full rounded-[10px] bg-[#1c1c1e]/70" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function HomeDashboard() {
  const { homeData, isLoading } = useFinance();

  if (isLoading) {
    return <HomeSkeleton />;
  }

  return (
    <div className="flex flex-col gap-4">
      {/* 4 KPI Cards */}
      <KpiCardsRow data={homeData} />

      {/* 2 Large Middle Panels: Cashflow + Principales catégories */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <CashflowCard data={homeData} />
        <TopCategoriesCard data={homeData} />
      </div>

      {/* 3 Bottom Widgets: Abonnements, Dernières opérations, Investissement */}
      <BottomWidgetsRow data={homeData} />
    </div>
  );
}
