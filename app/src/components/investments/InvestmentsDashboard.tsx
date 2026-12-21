"use client";

import { KPI_ROW_CLASS } from "@/lib/responsive";
import {
  SkeletonReveal,
  SkeletonKpiCard,
  SkeletonLineCard,
  SkeletonListCard,
  SkeletonPulse,
  SkeletonTilesCard,
} from "@/components/ui/Skeleton";
import { useMemo, useState } from "react";
import { useFinance } from "@/components/FinanceProvider";
import type { PositionItem } from "@/lib/financeTypes";
import { findCatalogAssetBySymbol } from "@/lib/marketCatalog";
import { computePortfolioSummary } from "@/lib/investmentCalculations";
import type { InvestmentAssetClass, InvestmentEnvelope, InvestmentOrder } from "@/lib/types";
import { InvestmentsKpiRow } from "./InvestmentsKpiRow";
import { PortfolioEvolutionCard } from "./PortfolioEvolutionCard";
import { PositionsCard } from "./PositionsCard";
import { DcaMonthlyCard } from "./DcaMonthlyCard";
import { PortfolioNewsCard } from "./PortfolioNewsCard";
import { TargetAllocationCard } from "./TargetAllocationCard";
import { PositionDetailModal } from "./PositionDetailModal";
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
      <div className={`${KPI_ROW_CLASS} xl:grid-cols-4`}>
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
        <SkeletonListCard rows={3} />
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
  const [editingOrder, setEditingOrder] = useState<InvestmentOrder | null>(null);
  const [detailPosition, setDetailPosition] = useState<PositionItem | null>(null);
  // Position dont la fiche a ouvert la fenêtre d'ordre : on y revient ensuite.
  const [returnPosition, setReturnPosition] = useState<PositionItem | null>(null);

  // Détail (PRU, quantité, ordres) calculé sur les mêmes ordres et cours que la carte.
  const positionDetail = useMemo(() => {
    if (!detailPosition) return null;
    const summary = computePortfolioSummary(investments, marketQuotes);
    return summary.positions.find((p) => p.key === detailPosition.id) ?? null;
  }, [detailPosition, investments, marketQuotes]);

  // Même racine pendant et après le chargement : SkeletonReveal enchaîne skeleton et contenu.
  if (isLoading) {
    return (
      <>
        <SkeletonReveal loading skeleton={<InvestmentsSkeleton />} />
      </>
    );
  }

  function handleOpenNewOrder() {
    setPrefilledAsset(null);
    setEditingOrder(null);
    setReturnPosition(null);
    setOrderModalOpen(true);
  }

  function closeOrderModal() {
    setOrderModalOpen(false);
    setPrefilledAsset(null);
    setEditingOrder(null);
    setReturnPosition(null);
  }

  function handleBackToPosition() {
    const pos = returnPosition;
    closeOrderModal();
    setDetailPosition(pos);
  }

  function handleEditOrder(order: InvestmentOrder) {
    setReturnPosition(detailPosition);
    setDetailPosition(null);
    setPrefilledAsset(null);
    setEditingOrder(order);
    setOrderModalOpen(true);
  }

  function handleOpenPositionDetail(pos: PositionItem) {
    if (isDemoMode) return;
    setDetailPosition(pos);
  }

  function handleSelectPosition(pos: PositionItem) {
    if (isDemoMode) return;
    setReturnPosition(detailPosition);
    setDetailPosition(null);
    setEditingOrder(null);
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
      <SkeletonReveal loading={false} skeleton={<InvestmentsSkeleton />} className="flex flex-col gap-4">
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
            onSelectPosition={!isDemoMode ? handleOpenPositionDetail : undefined}
          />
        </div>

        {/* Ligne 3 — Suivi DCA mensuel + Actualités + Répartition */}
        <section
          aria-label="DCA, actualités et répartition du portefeuille"
          className="grid grid-cols-1 gap-4 lg:grid-cols-3"
        >
          <DcaMonthlyCard data={investmentsData} />
          <PortfolioNewsCard data={investmentsData} />
          <TargetAllocationCard data={investmentsData} />
        </section>
      </SkeletonReveal>

      <PositionDetailModal
        position={detailPosition}
        detail={positionDetail}
        onClose={() => setDetailPosition(null)}
        onReinforce={handleSelectPosition}
        onEditOrder={handleEditOrder}
      />

      <InvestmentOrderModal
        open={orderModalOpen}
        quotes={marketQuotes}
        initialAsset={prefilledAsset}
        editingOrder={editingOrder}
        onClose={closeOrderModal}
        onBack={returnPosition ? handleBackToPosition : undefined}
        onAddOrder={addInvestmentOrder}
        onUpdateOrder={updateInvestmentOrder}
        onDeleteOrder={deleteInvestmentOrder}
      />
    </>
  );
}
