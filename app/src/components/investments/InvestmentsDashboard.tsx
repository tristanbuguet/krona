"use client";

import {
  FadeIn,
  SkeletonKpiCard,
  SkeletonLineCard,
  SkeletonListCard,
  SkeletonPulse,
  SkeletonRingCard,
  SkeletonTilesCard,
} from "@/components/ui/Skeleton";
import { useState } from "react";
import { useFinance } from "@/components/FinanceProvider";
import type { PositionItem } from "@/lib/financeTypes";
import { findCatalogAssetBySymbol } from "@/lib/marketCatalog";
import type { InvestmentAssetClass, InvestmentEnvelope } from "@/lib/types";
import { InvestmentsKpiRow } from "./InvestmentsKpiRow";
import { PortfolioEvolutionCard } from "./PortfolioEvolutionCard";
import { PositionsCard } from "./PositionsCard";
import { DcaMonthlyCard } from "./DcaMonthlyCard";
import { PortfolioNewsCard } from "./PortfolioNewsCard";
import { AllocationCard } from "./AllocationCard";
import {
  InvestmentOrderModal,
  type OrderAssetPrefill,
} from "./InvestmentOrderModal";

function resolveEnvelopeFromPosition(pos: PositionItem): InvestmentEnvelope {
  if (pos.envelope === "pea") return "PEA";
  if (pos.envelope === "cto") return "CTO";
  if (pos.envelope === "or") return "Or & Matières";
  if (pos.envelope === "crypto") return "Crypto";
  if (pos.envelope === "assurance-vie") return "Assurance Vie";
  const label = (pos.envelopeLabel || "").toLowerCase();
  if (label.includes("pea")) return "PEA";
  if (label.includes("trade") || label.includes("cto")) return "CTO";
  if (label.includes("or")) return "Or & Matières";
  if (label.includes("crypto")) return "Crypto";
  if (label.includes("assurance")) return "Assurance Vie";
  return "Autre";
}

function resolveAssetClassFromPosition(raw: string): InvestmentAssetClass {
  const lower = (raw || "").toLowerCase();
  if (lower.includes("etf")) return "ETF";
  if (lower.includes("action")) return "Action";
  if (lower.includes("or") || lower.includes("mati")) return "Or & Matières";
  if (lower.includes("crypto")) return "Crypto";
  return "Autre";
}

function InvestmentsSkeleton() {
  return (
    <SkeletonPulse label="Chargement du portefeuille" className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, idx) => (
          <SkeletonKpiCard key={idx} />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <SkeletonLineCard />
        <SkeletonTilesCard tiles={3} />
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <SkeletonListCard rows={2} />
        <SkeletonListCard rows={4} />
        <SkeletonRingCard />
      </div>
    </SkeletonPulse>
  );
}

export function InvestmentsDashboard() {
  const {
    investmentsData,
    investments,
    marketQuotes,
    isLoading,
    isDemoMode,
    isLoadingMarket,
    marketError,
    addInvestmentOrder,
    updateInvestmentOrder,
    deleteInvestmentOrder,
  } = useFinance();
  const [orderModalOpen, setOrderModalOpen] = useState(false);
  const [prefilledAsset, setPrefilledAsset] = useState<OrderAssetPrefill | null>(null);

  if (isLoading) {
    return <InvestmentsSkeleton />;
  }

  function handleOpenNewOrder() {
    setPrefilledAsset(null);
    setOrderModalOpen(true);
  }

  function handleSelectPosition(pos: PositionItem) {
    if (isDemoMode) return;
    const rawSymbol = (pos.symbol || pos.id.split("::")[0] || pos.ticker).trim().toUpperCase();
    const cat = findCatalogAssetBySymbol(rawSymbol);
    const resolvedEnvelope = resolveEnvelopeFromPosition(pos);
    setPrefilledAsset({
      symbol: rawSymbol,
      name: cat?.name || pos.name,
      isin: cat?.isin,
      exchange: cat?.exchange || (rawSymbol.endsWith(".PA") ? "Euronext Paris" : "Bourse"),
      currency: cat?.currency || "EUR",
      assetClass: cat?.assetClass || resolveAssetClassFromPosition(pos.assetClass),
      defaultEnvelope: resolvedEnvelope,
      peaEligible: cat?.peaEligible ?? resolvedEnvelope === "PEA",
    });
    setOrderModalOpen(true);
  }

  return (
    <>
      <FadeIn className="flex flex-col gap-4">
        {/* Ligne 1 — 4 KPI Cards */}
        <InvestmentsKpiRow data={investmentsData} />

        {/* Ligne 2 — Évolution du portefeuille + Mes positions */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <PortfolioEvolutionCard data={investmentsData} />
          <PositionsCard
            data={investmentsData}
            isLoadingMarket={isLoadingMarket}
            marketError={marketError}
            onManagePositions={!isDemoMode ? handleOpenNewOrder : undefined}
            onSelectPosition={!isDemoMode ? handleSelectPosition : undefined}
          />
        </div>

        {/* Ligne 3 — Suivi DCA mensuel + Actualités + Répartition */}
        <section
          aria-label="DCA, actualités et répartition du portefeuille"
          className="grid grid-cols-1 gap-4 lg:grid-cols-3"
        >
          <DcaMonthlyCard data={investmentsData} />
          <PortfolioNewsCard data={investmentsData} />
          <AllocationCard data={investmentsData} />
        </section>
      </FadeIn>

      <InvestmentOrderModal
        open={orderModalOpen}
        orders={investments.orders}
        quotes={marketQuotes}
        initialAsset={prefilledAsset}
        onClose={() => {
          setOrderModalOpen(false);
          setPrefilledAsset(null);
        }}
        onAddOrder={addInvestmentOrder}
        onUpdateOrder={updateInvestmentOrder}
        onDeleteOrder={deleteInvestmentOrder}
      />
    </>
  );
}
