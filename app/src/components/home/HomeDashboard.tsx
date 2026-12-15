"use client";

import { AlertCircle, RefreshCw } from "lucide-react";
import { useBankSync, useFinance } from "@/components/FinanceProvider";
import { useSettings } from "@/components/SettingsProvider";
import { BoursoBankLogo } from "@/components/home/BrandAndCategoryIcons";
import { MODAL_BUTTON_PRIMARY_CLASS } from "@/components/ui/Modal";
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
  const { settings } = useSettings();
  const { isSyncingBank, bankSyncError, connectBank } = useBankSync();

  if (isLoading) {
    return <HomeSkeleton />;
  }

  return (
    <div className="flex flex-col gap-4">
      {!settings.bankConnected && (
        <div className="flex flex-col gap-3 rounded-[18px] border border-[#2b2b2d] bg-[#121214] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <span
              aria-hidden="true"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#262629] bg-[#1b1b1e] text-[#f5f5f5]"
            >
              <BoursoBankLogo className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="text-[14px] font-medium text-[#f5f5f5]">
                Compte BoursoBank déconnecté
              </p>
              <p className="truncate text-[12.5px] text-[#8e8e92]">
                Reconnectez votre banque pour importer vos comptes, opérations et abonnements.
              </p>
              {bankSyncError && (
                <p className="mt-1 flex items-center gap-1.5 text-[12px] text-[#ffb085]">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[#ff6908]" />
                  <span>{bankSyncError}</span>
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            disabled={isSyncingBank}
            onClick={() => void connectBank()}
            className={`${MODAL_BUTTON_PRIMARY_CLASS} inline-flex shrink-0 items-center justify-center gap-2`}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 stroke-[2] text-[#101010] ${
                isSyncingBank ? "animate-spin" : ""
              }`}
            />
            <span>{isSyncingBank ? "Connexion…" : "Connecter BoursoBank"}</span>
          </button>
        </div>
      )}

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
