"use client";

import { useId, useMemo, useState } from "react";
import { useChartTransition, useEntryAnimation } from "@/components/ui/EntryAnimation";
import { motion } from "framer-motion";
import { formatEuro } from "@/lib/format";
import { buildSmoothPath } from "@/lib/svgCharts";
import type { CashflowRangeKey, HomeComputedData } from "@/lib/financeTypes";
import { CHART_EASE, CHART_TRANSITION } from "@/lib/chartMotion";
import { TrendTriangle } from "@/components/ui/TrendTriangle";
import { computeNiceScale, formatAxisEuroTicks } from "@/lib/chartScale";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { CHART_DIM_COLOR, ChartCursorDot, SplitPath, useChartWidth } from "@/components/ui/ChartScrub";
import { usePeriod } from "@/components/PeriodProvider";
import { useFinance } from "@/components/FinanceProvider";
import { PALETTE } from "@/lib/palette";

/** Barres des mois après le curseur : plus sombres que la courbe grisée, qui reste lisible. */
const DIM_BAR_COLOR = "#26262a";

interface CashflowCardProps {
  data: HomeComputedData;
}

export function CashflowCard({ data }: CashflowCardProps) {
  const entry = useEntryAnimation();
  const chartTransition = useChartTransition();
  const [range, setRange] = useState<CashflowRangeKey>("6m");
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const { selectedMonth, setSelectedMonth } = usePeriod();
  const { availableMonths } = useFinance();
  const selectableMonths = useMemo(
    () => new Set(availableMonths.map((opt) => opt.key)),
    [availableMonths]
  );
  const clipId = useId();
  const animKey = `${data.key}-${range}`;

  const series = data.cashflowSeries[range];
  const hasSeriesData =
    series.length > 0 &&
    series.some((pt) => pt.revenus > 0 || pt.depenses > 0 || pt.net !== 0);
  const { ref: chartRef, width: chartW } = useChartWidth();
  const chartH = 220;
  const padLeft = 50;
  const padRight = 14;
  const padTop = 16;
  const padBottom = 30;
  const plotW = chartW - padLeft - padRight;
  const plotH = chartH - padTop - padBottom;

  const { minVal, maxVal, yTicks, yLabels } = useMemo(() => {
    if (!hasSeriesData) {
      return { minVal: 0, maxVal: 300, yTicks: [0, 100, 200, 300], yLabels: ["0 €", "100 €", "200 €", "300 €"] };
    }
    const rawMax = Math.max(...series.flatMap((pt) => [pt.revenus, pt.depenses, pt.net]), 30);
    const rawMin = Math.min(...series.map((pt) => pt.net), 0);
    const scale = computeNiceScale(rawMin, rawMax);
    return { minVal: scale.min, maxVal: scale.max, yTicks: scale.ticks, yLabels: formatAxisEuroTicks(scale.ticks) };
  }, [series, hasSeriesData]);

  const getY = (val: number) =>
    padTop + plotH - ((val - minVal) / Math.max(maxVal - minVal, 1)) * plotH;
  const zeroY = getY(0);

  const slotW = plotW / Math.max(series.length, 1);
  // Barres à la largeur disponible : deux barres et leur écart tiennent dans 70 % d'un mois.
  const barGap = range === "6m" ? 6 : 3;
  const barWidth = Math.max(3, Math.min(range === "6m" ? 18 : 10, (slotW * 0.7 - barGap) / 2));

  const labelEvery = slotW < 34 ? 2 : 1;

  const netLinePoints = series.map((pt, idx) => ({
    x: padLeft + slotW * idx + slotW / 2,
    y: getY(pt.net),
  }));
  const netLinePath = buildSmoothPath(netLinePoints);

  const activePoint = hoveredIdx !== null ? series[hoveredIdx] : null;
  const displayNet = activePoint ? activePoint.net : data.cashflowHeadline.net;
  const displayRevenus = activePoint
    ? activePoint.revenus
    : data.cashflowHeadline.revenus;
  const displayDepenses = activePoint
    ? activePoint.depenses
    : data.cashflowHeadline.depenses;
  const displayMonthLabel = activePoint ? activePoint.fullLabel : data.monthLabel;

  return (
    <section
      aria-label="Graphique du cashflow"
      className="flex flex-col gap-5 rounded-[18px] border border-line bg-surface p-5 sm:p-6"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-[17px] font-semibold tracking-tight text-foreground">
            Cashflow
          </h2>
          <p className="text-[14px] text-muted-foreground">
            Revenus, dépenses et solde net · {range === "6m" ? "6 derniers mois" : "12 derniers mois"}
          </p>
        </div>

        {/* Period segmented control */}
        <SegmentedControl
          options={[
            { key: "6m", label: "6 mois" },
            { key: "1y", label: "1 an" },
          ]}
          value={range}
          onChange={(next) => {
            setRange(next);
            setHoveredIdx(null);
          }}
          ariaLabel="Période du cashflow"
        />
      </div>

      {/* Headline net metric (updated inline on hover without layout shift) */}
      <div className="flex items-baseline justify-between gap-3">
        {/* Le libellé passe sous le chiffre : à côté, il ne restait parfois qu'un « C » */}
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <p className="inline-flex shrink-0 items-baseline gap-2 font-serif text-[36px] sm:text-[40px] font-semibold leading-none tracking-tight text-foreground tabular-nums">
            <TrendTriangle
              direction={displayNet >= 0 ? "up" : "down"}
              className={`h-3 w-3 self-center ${
                displayNet >= 0 ? "text-positive" : "text-negative"
              }`}
            />
            <span>{formatEuro(displayNet)}</span>
          </p>
          <span className="truncate text-[14px] text-muted-foreground tabular-nums">
            Cashflow net · {displayMonthLabel}
          </span>
        </div>

        <div className="hidden sm:flex shrink-0 items-center gap-3 text-[13px] text-muted-foreground tabular-nums">
          <span>
            Revenus{" "}
            <strong className="font-medium text-foreground">
              {formatEuro(displayRevenus)}
            </strong>
          </span>
          <span className="text-track">·</span>
          <span>
            Dépenses{" "}
            <strong className="font-medium text-foreground">
              {formatEuro(displayDepenses)}
            </strong>
          </span>
        </div>
      </div>

      {/* SVG Paired Bar + Net Cashflow Curve */}
      <div ref={chartRef} className="relative w-full flex-1 sm:min-h-[210px]">
        {!hasSeriesData && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
            <span className="rounded-[8px] border border-line bg-surface-raised/90 px-3.5 py-2 text-[13px] text-subtle">
              Aucune donnée de cashflow sur cette période.
            </span>
          </div>
        )}
        <svg
          viewBox={`0 0 ${chartW} ${chartH}`}
          className="h-auto w-full overflow-visible"
          role="img"
          aria-label="Évolution mensuelle des revenus, des dépenses et du solde net"
        >
          <defs>
            <clipPath id={clipId}>
              <motion.rect
                key={`clip-${animKey}`}
                x={padLeft - 8}
                y={0}
                height={chartH}
                initial={entry ? { width: 0 } : false}
                animate={{ width: plotW + 16 }}
                transition={chartTransition}
              />
            </clipPath>
          </defs>
          {/* Horizontal round-dotted gridlines & Y labels */}
          {yTicks.map((tick, tickIdx) => {
            const y = getY(tick);
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={chartW - padRight}
                  y2={y}
                  stroke={tick === 0 && minVal < 0 ? PALETTE.track : "#2a2a2e"}
                  strokeDasharray={tick === 0 && minVal < 0 ? undefined : "0.1 6"}
                  strokeLinecap="round"
                  strokeWidth="1.5"
                />
                <text
                  x={padLeft - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  fill={PALETTE.subtle}
                  fontSize="10.5"
                  className="tabular-nums"
                >
                  {yLabels[tickIdx]}
                </text>
              </g>
            );
          })}

          {/* Monthly grouped bars */}
          {series.map((pt, idx) => {
            const centerX = padLeft + slotW * idx + slotW / 2;
            const revH = zeroY - getY(pt.revenus);
            const depH = zeroY - getY(pt.depenses);
            const revX = centerX - barWidth - barGap / 2;
            const depX = centerX + barGap / 2;
            const isHovered = hoveredIdx === idx;
            // Comme sur les courbes : les mois après le curseur passent au second plan.
            const dimmed = hoveredIdx !== null && idx > hoveredIdx;
            // Clic sur un mois : bascule la période globale sur ce mois.
            const canSelect = selectableMonths.has(pt.monthKey) && pt.monthKey !== selectedMonth;
            // La série se recale sur le mois choisi : on efface le survol pour ne pas afficher un autre mois.
            const selectMonth = () => {
              setHoveredIdx(null);
              setSelectedMonth(pt.monthKey);
            };

            return (
              <g
                key={pt.month}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                onFocus={() => setHoveredIdx(idx)}
                onBlur={() => setHoveredIdx(null)}
                onClick={canSelect ? selectMonth : undefined}
                onKeyDown={
                  canSelect
                    ? (e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          selectMonth();
                        }
                      }
                    : undefined
                }
                role={canSelect ? "button" : undefined}
                tabIndex={canSelect ? 0 : undefined}
                aria-label={canSelect ? `Afficher ${pt.fullLabel}` : undefined}
                className={`outline-none ${canSelect ? "cursor-pointer" : "cursor-default"}`}
              >
                {/* Invisible hit column */}
                <rect
                  x={padLeft + slotW * idx}
                  y={padTop}
                  width={slotW}
                  height={plotH + padBottom}
                  fill="transparent"
                />

                {isHovered && (
                  <rect
                    x={padLeft + slotW * idx + 3}
                    y={padTop}
                    width={slotW - 6}
                    height={plotH}
                    rx="8"
                    fill="#ffffff"
                    fillOpacity="0.03"
                  />
                )}

                {/* Revenus bar */}
                <motion.rect
                  key={`rev-${animKey}-${pt.month}`}
                  x={revX}
                  width={barWidth}
                  rx={Math.min(range === "6m" ? 5 : 3, barWidth / 2)}
                  initial={entry ? { y: zeroY, height: 0, fill: "#3567ff" } : false}
                  animate={{
                    fill: dimmed ? DIM_BAR_COLOR : "#3567ff",
                    y: zeroY - revH,
                    height: revH,
                  }}
                  transition={{
                    y: CHART_TRANSITION,
                    height: CHART_TRANSITION,
                    fill: { duration: 0.2, ease: CHART_EASE },
                  }}
                />

                {/* Dépenses bar */}
                <motion.rect
                  key={`dep-${animKey}-${pt.month}`}
                  x={depX}
                  width={barWidth}
                  rx={Math.min(range === "6m" ? 5 : 3, barWidth / 2)}
                  initial={entry ? { y: zeroY, height: 0, fill: PALETTE.subtle } : false}
                  animate={{
                    fill: dimmed ? DIM_BAR_COLOR : PALETTE.subtle,
                    y: zeroY - depH,
                    height: depH,
                  }}
                  transition={{
                    y: CHART_TRANSITION,
                    height: CHART_TRANSITION,
                    fill: { duration: 0.2, ease: CHART_EASE },
                  }}
                />

                {/* Libellé du mois : un sur deux quand la place manque (1 an sur téléphone) */}
                {(isHovered ||
                  ((series.length - 1 - idx) % labelEvery === 0 &&
                    !(labelEvery > 1 && hoveredIdx !== null && Math.abs(idx - hoveredIdx) < labelEvery))) && (
                <text
                  x={centerX}
                  y={chartH - 6}
                  textAnchor="middle"
                  fill={isHovered ? PALETTE.foreground : PALETTE.subtle}
                  fontSize="12"
                  fontWeight={isHovered ? "500" : "400"}
                >
                  {pt.month}
                </text>
                )}
              </g>
            );
          })}

          {/* Net cashflow curve & nodes revealed synchronously */}
          <g clipPath={`url(#${clipId})`} pointerEvents="none">
            <SplitPath
              d={netLinePath}
              cursorX={hoveredIdx !== null ? netLinePoints[hoveredIdx]?.x ?? null : null}
              width={chartW}
              height={chartH}
              stroke={PALETTE.positive}
            />

            {netLinePoints.map((pt, idx) => {
              const isHovered = hoveredIdx === idx;
              const isAfter = hoveredIdx !== null && idx > hoveredIdx;
              if (isHovered) {
                return <ChartCursorDot key={idx} x={pt.x} y={pt.y} color={PALETTE.positive} />;
              }
              return (
                <circle
                  key={idx}
                  cx={pt.x}
                  cy={pt.y}
                  r="2.5"
                  fill={isAfter ? CHART_DIM_COLOR : PALETTE.positive}
                  stroke={PALETTE.surface}
                  strokeWidth="1.5"
                />
              );
            })}
          </g>
        </svg>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-5 pt-1">
        <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
          <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-[#3567ff]" />
          <span>Revenus</span>
        </div>
        <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
          <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-subtle" />
          <span>Dépenses</span>
        </div>
        <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
          <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-positive" />
          <span>Solde net</span>
        </div>
      </div>
    </section>
  );
}
