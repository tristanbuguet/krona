"use client";

import { useId, useMemo, useState } from "react";
import { ChevronRight, Plus } from "lucide-react";
import {
  Modal,
  MODAL_BUTTON_PRIMARY_CLASS,
  MODAL_SECTION_CLASS,
} from "@/components/ui/Modal";
import { CloseButton } from "@/components/ui/CloseButton";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import type { PositionChartRange } from "@/lib/chartScrub";
import { formatEuro, formatPercent } from "@/lib/format";
import type { PositionItem } from "@/lib/financeTypes";
import type { ComputedPosition } from "@/lib/investmentCalculations";
import { isDcaContribution, type InvestmentOrder } from "@/lib/types";
import { useSettings } from "@/components/SettingsProvider";
import { PositionBrandIcon } from "./PositionBrandIcon";
import { POSITION_RANGE_OPTIONS, PositionTile } from "./PositionsCard";
import { usePositionCharts } from "./usePositionCharts";
import { formatEnvelopeShort, formatOrderDateLabel } from "./orderForm";
import { PALETTE } from "@/lib/palette";

interface PositionDetailModalProps {
  position: PositionItem | null;
  detail: ComputedPosition | null;
  onClose: () => void;
  onReinforce: (position: PositionItem) => void;
  onEditOrder: (order: InvestmentOrder) => void;
}

function formatQuantity(value: number): string {
  return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 6 }).format(value);
}

function Stat({ label, value, valueClassName = "text-foreground" }: {
  label: string;
  value: string;
  valueClassName?: string;
}) {
  return (
    <div className="px-3.5 py-3">
      <p className="text-[12px] text-subtle">{label}</p>
      <p className={`mt-1 text-[15px] font-medium tabular-nums ${valueClassName}`}>{value}</p>
    </div>
  );
}

/** Détail d'une position : PRU, quantité, plus-value et ordres passés. */
export function PositionDetailModal({
  position,
  detail,
  onClose,
  onReinforce,
  onEditOrder,
}: PositionDetailModalProps) {
  const titleId = useId();
  const { settings } = useSettings();
  const open = Boolean(position && detail);
  const [chartRange, setChartRange] = useState<PositionChartRange>("1d");
  const chartPositions = useMemo(() => (position ? [position] : []), [position]);
  const seriesById = usePositionCharts(chartPositions, chartRange);

  return (
    <Modal open={open} onClose={onClose} ariaLabelledBy={titleId} maxWidthClassName="max-w-md">
      {position && detail && (
        <div className="flex flex-col gap-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <PositionBrandIcon
                brandKey={position.brandKey}
                ticker={position.ticker}
                symbol={detail.symbol}
                name={position.name}
                accentColor={position.accentColor || PALETTE.brandBlue}
              />
              <div className="min-w-0">
                <h2 id={titleId} className="truncate text-[17px] font-semibold tracking-tight text-foreground">
                  {position.name}
                </h2>
                <p className="truncate text-[12px] text-subtle tabular-nums">
                  {position.ticker} · {formatEnvelopeShort(detail.envelope)}
                </p>
              </div>
            </div>
            <CloseButton onClick={onClose} />
          </div>

          {/* Cours sur la période choisie, à parcourir du doigt ou à la souris */}
          <div className="flex flex-col gap-2.5">
            <SegmentedControl
              options={POSITION_RANGE_OPTIONS}
              value={chartRange}
              onChange={setChartRange}
              ariaLabel="Période de la courbe"
              fullWidth
            />
            <PositionTile
              pos={position}
              series={seriesById.get(position.id) ?? null}
              range={chartRange}
              animKey={`detail-${position.id}-${chartRange}`}
              weight={0}
              isWide={false}
              variant="detail"
              unitPrice={detail.currentPriceEur}
              unitPriceLabel={detail.hasLiveQuote ? "Cours du titre" : "Dernier cours connu"}
            />
          </div>

          <div className={`${MODAL_SECTION_CLASS} grid grid-cols-2 [&>*:nth-child(even)]:border-l [&>*:nth-child(n+3)]:border-t [&>*]:border-white/[0.06]`}>
            <Stat label="Valorisation" value={formatEuro(detail.currentValueEur, { decimals: 2 })} />
            <Stat
              label={detail.unrealizedPnlEur < 0 ? "Moins-value latente" : "Plus-value latente"}
              value={`${formatEuro(detail.unrealizedPnlEur, { decimals: 2, signed: true })} · ${formatPercent(detail.unrealizedPnlPct, 1)}`}
              valueClassName={detail.unrealizedPnlEur < 0 ? "text-negative" : "text-positive"}
            />
            <Stat label="Quantité" value={formatQuantity(detail.quantity)} />
            <Stat label="Votre prix moyen" value={formatEuro(detail.pruEur, { decimals: 2 })} />
            <Stat label="Capital investi" value={formatEuro(detail.costBasisEur, { decimals: 2 })} />
            <Stat label="Part du portefeuille" value={formatPercent(detail.weightPct, 0)} />
          </div>

          <div className="flex flex-col gap-2">
            <h3 className="text-[13px] font-medium text-muted-foreground">
              Ordres ({detail.orders.length})
            </h3>
            <div className={`${MODAL_SECTION_CLASS} flex max-h-[220px] flex-col gap-0.5 overflow-y-auto overscroll-contain p-1.5 no-scrollbar`}>
              {detail.orders.map((ord) => {
                const total =
                  ord.type === "dividend"
                    ? ord.quantity * ord.unitPriceEur
                    : ord.quantity * ord.unitPriceEur + (ord.feesEur || 0);
                const typeLabel =
                  ord.type === "sell"
                    ? "Vente"
                    : ord.type === "dividend"
                      ? "Dividende"
                      : isDcaContribution(ord, settings.monthlyDcaGoal)
                        ? "Achat programmé"
                        : "Achat ponctuel";
                return (
                  <button
                    key={ord.id}
                    type="button"
                    onClick={() => onEditOrder(ord)}
                    aria-label={`Modifier : ${typeLabel} du ${formatOrderDateLabel(ord.date)}`}
                    className="group flex w-full items-center justify-between gap-3 rounded-[8px] px-2.5 py-2 text-left transition-colors duration-150 hover:bg-control cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-medium text-foreground">{typeLabel}</p>
                      <p className="truncate text-[12px] text-subtle tabular-nums">
                        {formatOrderDateLabel(ord.date)}
                        {ord.type !== "dividend" &&
                          ` · ${formatQuantity(ord.quantity)} × ${formatEuro(ord.unitPriceEur, { decimals: 2 })}`}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 text-[13px] font-medium tabular-nums ${
                        ord.type === "buy" ? "text-foreground" : "text-positive"
                      }`}
                    >
                      {formatEuro(ord.type === "buy" ? -total : total, { decimals: 2, signed: true })}
                    </span>
                    <ChevronRight className="-mr-1 h-3.5 w-3.5 shrink-0 stroke-[1.75] text-faint transition-colors group-hover:text-muted-foreground" />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => onReinforce(position)}
              className={`inline-flex items-center gap-1.5 ${MODAL_BUTTON_PRIMARY_CLASS}`}
            >
              <Plus className="h-3.5 w-3.5 stroke-[2]" />
              Renforcer
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
