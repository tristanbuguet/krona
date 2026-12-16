"use client";

import { useId, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { formatEuro } from "@/lib/format";
import { buildSmoothPath } from "@/lib/svgCharts";
import type { CashflowRangeKey, HomeComputedData } from "@/lib/financeTypes";
import { CHART_EASE, CHART_TRANSITION } from "@/lib/chartMotion";
import { TrendTriangle } from "@/components/ui/TrendTriangle";
import { SegmentedControl } from "@/components/ui/SegmentedControl";

interface CashflowCardProps {
  data: HomeComputedData;
}

function formatAxisEuro(val: number): string {
  if (val === 0) return "0 €";
  if (Math.abs(val) < 1500) {
    return `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(Math.round(val))} €`;
  }
  const k = val / 1000;
  const formatted = Number.isInteger(k)
    ? k.toString()
    : k.toFixed(1).replace(".", ",");
  return `${formatted} k€`;
}

export function CashflowCard({ data }: CashflowCardProps) {
  const [range, setRange] = useState<CashflowRangeKey>("6m");
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const clipId = useId();
  const animKey = `${data.key}-${range}`;

  const series = data.cashflowSeries[range];
  const hasSeriesData =
    series.length > 0 &&
    series.some((pt) => pt.revenus > 0 || pt.depenses > 0 || pt.net !== 0);
  const chartW = 620;
  const chartH = 220;
  const padLeft = 50;
  const padRight = 14;
  const padTop = 16;
  const padBottom = 30;
  const plotW = chartW - padLeft - padRight;
  const plotH = chartH - padTop - padBottom;

  const { maxVal, yTicks } = useMemo(() => {
    if (!hasSeriesData) {
      return { maxVal: 300, yTicks: [0, 100, 200, 300] };
    }
    const rawMax = Math.max(
      ...series.flatMap((pt) => [pt.revenus, pt.depenses, Math.max(0, pt.net)]),
      30
    );
    const targetInterval = Math.max((rawMax * 1.12) / 3, 1);
    const magnitude = Math.pow(10, Math.floor(Math.log10(targetInterval)));
    const niceMultipliers = [1, 2, 2.5, 5, 10];
    let step = magnitude * 10;
    for (const m of niceMultipliers) {
      const candidate = magnitude * m;
      if (candidate >= targetInterval) {
        step = candidate;
        break;
      }
    }
    step = Math.max(5, Math.round(step));
    if (step * 3 < rawMax * 1.04) {
      const nextIdx = niceMultipliers.findIndex((m) => Math.round(magnitude * m) > step);
      step = nextIdx !== -1 ? Math.round(magnitude * niceMultipliers[nextIdx]) : step * 2;
    }

    const roundedMax = step * 3;
    const ticks = [0, step, step * 2, roundedMax];
    return { maxVal: roundedMax, yTicks: ticks };
  }, [series, hasSeriesData]);

  const getY = (val: number) =>
    padTop + plotH - (Math.max(0, val) / maxVal) * plotH;

  const slotW = plotW / Math.max(series.length, 1);
  const barWidth = range === "6m" ? 18 : 10;
  const barGap = range === "6m" ? 6 : 3;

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
      aria-label="Graphique Cashflow"
      className="flex flex-col gap-5 rounded-[18px] border border-line bg-surface p-6 sm:p-7"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-[17px] font-semibold tracking-tight text-foreground">
            Graphique Cashflow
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
        <div className="flex items-baseline gap-2.5 min-w-0 flex-1">
          <p className="inline-flex shrink-0 items-baseline gap-2 font-serif text-[38px] sm:text-[42px] font-semibold leading-none tracking-tight text-foreground tabular-nums">
            <TrendTriangle
              direction={displayNet >= 0 ? "up" : "down"}
              className={`h-3 w-3 self-center ${
                displayNet >= 0 ? "text-positive" : "text-negative"
              }`}
            />
            <span>{formatEuro(Math.abs(displayNet))}</span>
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
          <span className="text-[#3a3a3d]">·</span>
          <span>
            Dépenses{" "}
            <strong className="font-medium text-foreground">
              {formatEuro(displayDepenses)}
            </strong>
          </span>
        </div>
      </div>

      {/* SVG Paired Bar + Net Cashflow Curve */}
      <div className="relative flex-1 w-full min-h-[210px]">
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
                initial={{ width: 0 }}
                animate={{ width: plotW + 16 }}
                transition={CHART_TRANSITION}
              />
            </clipPath>
          </defs>
          {/* Horizontal round-dotted gridlines & Y labels */}
          {yTicks.map((tick) => {
            const y = getY(tick);
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={chartW - padRight}
                  y2={y}
                  stroke="#2a2a2e"
                  strokeDasharray="0.1 6"
                  strokeLinecap="round"
                  strokeWidth="1.5"
                />
                <text
                  x={padLeft - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  fill="#858589"
                  fontSize="10.5"
                  className="tabular-nums"
                >
                  {formatAxisEuro(tick)}
                </text>
              </g>
            );
          })}

          {/* Monthly grouped bars */}
          {series.map((pt, idx) => {
            const centerX = padLeft + slotW * idx + slotW / 2;
            const revH = (pt.revenus / maxVal) * plotH;
            const depH = (pt.depenses / maxVal) * plotH;
            const revX = centerX - barWidth - barGap / 2;
            const depX = centerX + barGap / 2;
            const isHovered = hoveredIdx === idx;
            const dimmed = hoveredIdx !== null && !isHovered;

            return (
              <g
                key={pt.month}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="cursor-pointer"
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
                  rx={range === "6m" ? 5 : 3}
                  fill="#3567ff"
                  initial={{ y: padTop + plotH, height: 0, fillOpacity: 1 }}
                  animate={{
                    y: padTop + plotH - revH,
                    height: revH,
                    fillOpacity: dimmed ? 0.32 : 1,
                  }}
                  transition={{
                    y: CHART_TRANSITION,
                    height: CHART_TRANSITION,
                    fillOpacity: { duration: 0.2, ease: CHART_EASE },
                  }}
                />

                {/* Dépenses bar */}
                <motion.rect
                  key={`dep-${animKey}-${pt.month}`}
                  x={depX}
                  width={barWidth}
                  rx={range === "6m" ? 5 : 3}
                  fill="#ff6908"
                  initial={{ y: padTop + plotH, height: 0, fillOpacity: 1 }}
                  animate={{
                    y: padTop + plotH - depH,
                    height: depH,
                    fillOpacity: dimmed ? 0.32 : 1,
                  }}
                  transition={{
                    y: CHART_TRANSITION,
                    height: CHART_TRANSITION,
                    fillOpacity: { duration: 0.2, ease: CHART_EASE },
                  }}
                />

                {/* Month label */}
                <text
                  x={centerX}
                  y={chartH - 6}
                  textAnchor="middle"
                  fill={isHovered ? "#f5f5f5" : "#858589"}
                  fontSize="11"
                  fontWeight={isHovered ? "500" : "400"}
                >
                  {pt.month}
                </text>
              </g>
            );
          })}

          {/* Net cashflow curve & nodes revealed synchronously */}
          <g clipPath={`url(#${clipId})`} pointerEvents="none">
            <path
              d={netLinePath}
              fill="none"
              stroke="#02d05c"
              strokeWidth="2.25"
              strokeLinecap="round"
            />

            {netLinePoints.map((pt, idx) => {
              const isHovered = hoveredIdx === idx;
              return (
                <g key={idx}>
                  {isHovered && (
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r="6"
                      fill="#02d05c"
                      fillOpacity="0.25"
                    />
                  )}
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={isHovered ? "3.5" : "2.5"}
                    fill="#02d05c"
                    stroke="#121214"
                    strokeWidth="1.5"
                  />
                </g>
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
          <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-negative" />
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
