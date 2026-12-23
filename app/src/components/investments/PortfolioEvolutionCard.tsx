"use client";

import { computeNiceScale } from "@/lib/chartScale";
import { useChartTransition, useEntryAnimation } from "@/components/ui/EntryAnimation";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { formatEuro, formatPercent } from "@/lib/format";
import { buildSmoothPath } from "@/lib/svgCharts";
import { buildAreaPath, resampleByX } from "@/lib/chartScrub";
import {
  CHART_LABEL_COLOR,
  ChartCursorDot,
  ChartReferenceLine,
  ChartYGrid,
  SplitPath,
  useChartScrub,
} from "@/components/ui/ChartScrub";
import type {
  InvestmentsComputedData,
  PortfolioRangeKey,
} from "@/lib/financeTypes";
import { TrendTriangle } from "@/components/ui/TrendTriangle";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { PALETTE } from "@/lib/palette";
import { CHART_CARD_H } from "@/lib/responsive";

interface PortfolioEvolutionCardProps {
  data: InvestmentsComputedData;
}

const PORTFOLIO_RANGE_OPTIONS: { key: PortfolioRangeKey; label: string }[] = [
  { key: "1m", label: "1 mois" },
  { key: "6m", label: "6 mois" },
  { key: "1a", label: "1 an" },
  { key: "max", label: "Max" },
];

/** Nombre de points des tracés, identique pour toutes les périodes (transition fluide). */
const MORPH_POINTS = 160;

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

export function PortfolioEvolutionCard({ data }: PortfolioEvolutionCardProps) {
  const entry = useEntryAnimation();
  const chartTransition = useChartTransition();
  const [range, setRange] = useState<PortfolioRangeKey>("1m");
  const [chartSize, setChartSize] = useState({ width: 620, height: 290 });
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const clipId = useId();
  const areaGradId = useId();

  useEffect(() => {
    const el = chartContainerRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setChartSize({
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        });
      }
    };

    updateSize();

    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const activeSeries = data.evolution[range];
  const points = activeSeries.points;
  const hasPoints = points.length > 0;

  const chartW = chartSize.width;
  const chartH = chartSize.height;
  const padLeft = 52;
  const padRight = 14;
  const padTop = 14;
  const padBottom = 28;
  const plotW = Math.max(chartW - padLeft - padRight, 40);
  const plotH = Math.max(chartH - padTop - padBottom, 40);

  const { minVal, maxVal, yTicks } = useMemo(() => {
    if (!hasPoints) {
      return { minVal: 0, maxVal: 300, yTicks: [0, 100, 200, 300] };
    }
    const allVals = points.flatMap((p) => [p.value, p.invested]);
    const rawMin = Math.min(...allVals);
    const rawMax = Math.max(...allVals);
    if (rawMax <= 0) {
      return { minVal: 0, maxVal: 300, yTicks: [0, 100, 200, 300] };
    }

    const scale = computeNiceScale(rawMin, rawMax, { includeZero: false, maxIntervals: 4, headroom: 0.08 });
    const minRounded = Math.max(0, scale.min);
    const ticks = scale.ticks.filter((t) => t >= minRounded);
    return { minVal: ticks[0], maxVal: scale.max, yTicks: ticks };
  }, [points, hasPoints]);

  const getY = (val: number) =>
    padTop +
    plotH -
    ((val - minVal) / Math.max(maxVal - minVal, 1)) * plotH;

  const getX = (idx: number) =>
    padLeft +
    (idx / Math.max(points.length - 1, 1)) * plotW;

  const valCoords = points.map((pt, idx) => ({ x: getX(idx), y: getY(pt.value) }));
  const invCoords = points.map((pt, idx) => ({ x: getX(idx), y: getY(pt.invested) }));
  const xs = useMemo(() => valCoords.map((c) => c.x), [valCoords]);
  const scrub = useChartScrub(xs, chartW);
  const hoveredIdx = scrub.activeIdx;

  // Tracés rééchantillonnés à nombre de points fixe : la courbe se transforme d'une période à l'autre.
  const valDraw = resampleByX(valCoords, MORPH_POINTS);
  const invDraw = resampleByX(invCoords, MORPH_POINTS);
  const valPath = buildSmoothPath(valDraw);
  const invPath = buildSmoothPath(invDraw);
  const areaPath = buildAreaPath(valPath, valDraw, padTop + plotH);

  const latestPoint = points[points.length - 1];
  const basePoint = points[0];
  const activePoint = hoveredIdx !== null ? points[hoveredIdx] ?? null : null;

  const displayPoint = activePoint ?? latestPoint ?? {
    label: "",
    fullLabel: data.monthLabel,
    value: data.patrimoineInvesti.value,
    invested: data.capitalInvesti.value,
  };
  const displayGain = displayPoint.value - displayPoint.invested;
  const displayDeltaPct =
    activePoint && basePoint
      ? ((activePoint.value - basePoint.value) / Math.max(basePoint.value, 1)) *
        100
      : activeSeries.deltaPct;
  const isDeltaPositive = displayDeltaPct >= 0;

  const cursorX = hoveredIdx !== null ? valCoords[hoveredIdx]?.x ?? null : null;
  const focusIdx = hoveredIdx ?? points.length - 1;
  // Libellés de l'axe des x : autant que la largeur le permet (7 au plus), sans chevauchement.
  const maxLabels = Math.max(3, Math.min(7, Math.floor(plotW / 52)));
  const labelStep = Math.max(1, Math.ceil(points.length / maxLabels));

  return (
    <section
      aria-label="Évolution du portefeuille"
      className={`flex flex-col gap-5 rounded-[18px] border border-line bg-surface p-5 sm:p-6 ${CHART_CARD_H}`}
    >
      {/* Header */}
      <div className="flex shrink-0 flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-[17px] font-semibold tracking-tight text-foreground">
            Évolution du portefeuille
          </h2>
          <p className="text-[14px] text-muted-foreground">{activeSeries.subtitle}</p>
        </div>

        {/* Period segmented control */}
        <SegmentedControl
          options={PORTFOLIO_RANGE_OPTIONS}
          value={range}
          onChange={(next) => {
            setRange(next);
            scrub.clear();
          }}
          ariaLabel="Période du portefeuille"
        />
      </div>

      {/* Headline inline valuation (updated on hover without layout shift) */}
      <div className="flex shrink-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-2">
        <div className="flex min-w-0 items-baseline gap-2.5">
          <p className="shrink-0 font-serif text-[36px] sm:text-[40px] font-semibold leading-none tracking-tight text-foreground tabular-nums">
            {formatEuro(displayPoint.value)}
          </p>
          <span
            className={`inline-flex shrink-0 items-center gap-1 text-[14px] font-medium tabular-nums ${
              isDeltaPositive ? "text-positive" : "text-negative"
            }`}
          >
            <TrendTriangle direction={isDeltaPositive ? "up" : "down"} />
            <span>{formatPercent(Math.abs(displayDeltaPct), 1)}</span>
          </span>
          <span className="truncate text-[14px] text-muted-foreground tabular-nums">
            · {displayPoint.fullLabel}
          </span>
        </div>

        <div className="hidden sm:flex shrink-0 items-center gap-3 text-[13px] text-muted-foreground tabular-nums">
          <span>
            Capital{" "}
            <strong className="font-medium text-foreground">
              {formatEuro(displayPoint.invested)}
            </strong>
          </span>
          <span className="text-track">·</span>
          <span>
            {displayGain >= 0 ? "Plus-value" : "Moins-value"}{" "}
            <strong
              className={`inline-flex items-center gap-1 font-medium ${
                displayGain >= 0 ? "text-positive" : "text-negative"
              }`}
            >
              <TrendTriangle direction={displayGain >= 0 ? "up" : "down"} />
              <span>{formatEuro(displayGain, { signed: true })}</span>
            </strong>
          </span>
        </div>
      </div>

      <div
        ref={chartContainerRef}
        className="relative aspect-[620/220] min-h-[214px] w-full flex-1 lg:aspect-auto lg:min-h-0"
      >
        {!hasPoints && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
            <span className="rounded-[8px] border border-line bg-surface-raised/90 px-3.5 py-2 text-[13px] text-subtle">
              Aucune donnée d&apos;évolution disponible.
            </span>
          </div>
        )}
        <svg
          viewBox={`0 0 ${chartW} ${chartH}`}
          className="h-auto w-full overflow-visible lg:absolute lg:inset-0 lg:h-full"
          role="img"
          aria-label="Courbe d'évolution de la valorisation du portefeuille et du capital investi"
        >
          <defs>
            <clipPath id={clipId}>
              <motion.rect
                key={`clip-${data.key}`}
                x={padLeft - 8}
                y={0}
                height={chartH}
                initial={entry ? { width: 0 } : false}
                animate={{ width: plotW + 16 }}
                transition={chartTransition}
              />
            </clipPath>
            <linearGradient id={areaGradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={PALETTE.brandBlue} stopOpacity="0.28" />
              <stop offset="100%" stopColor={PALETTE.brandBlue} stopOpacity="0.01" />
            </linearGradient>
          </defs>

          <ChartYGrid
            ticks={yTicks}
            labels={yTicks.map(formatAxisEuro)}
            yOf={getY}
            x1={padLeft}
            x2={chartW - padRight}
          />

          {/* Niveau de début de période */}
          {basePoint && (
            <ChartReferenceLine
              y={getY(basePoint.value)}
              x1={padLeft}
              x2={chartW - padRight}
            />
          )}

          <g clipPath={`url(#${clipId})`} pointerEvents="none">
            <SplitPath
              d={areaPath}
              cursorX={cursorX}
              width={chartW}
              height={chartH}
              fill={`url(#${areaGradId})`}
              dimColor="transparent"
              morph
            />
            <SplitPath
              d={invPath}
              cursorX={cursorX}
              width={chartW}
              height={chartH}
              stroke="#a163f0"
              strokeOpacity={0.8}
              strokeWidth={1.75}
              dashArray="0.1 5.5"
              morph
            />
            <SplitPath
              d={valPath}
              cursorX={cursorX}
              width={chartW}
              height={chartH}
              stroke={PALETTE.brandBlue}
              morph
            />

            {hoveredIdx !== null && invCoords[hoveredIdx] && (
              <circle
                cx={invCoords[hoveredIdx].x}
                cy={invCoords[hoveredIdx].y}
                r="3.25"
                fill="#a163f0"
                stroke={PALETTE.surface}
                strokeWidth="1.5"
              />
            )}
            {valCoords[focusIdx] && (
              <ChartCursorDot
                x={valCoords[focusIdx].x}
                y={valCoords[focusIdx].y}
                color={PALETTE.brandBlue}
              />
            )}
          </g>


          {points.map((pt, idx) => {
            const isHovered = hoveredIdx === idx;
            // Compté depuis la fin : le dernier point (aujourd'hui) a toujours son libellé.
            const isRegular = (points.length - 1 - idx) % labelStep === 0;
            const isCovered =
              hoveredIdx !== null && !isHovered && Math.abs(idx - hoveredIdx) < labelStep;
            if ((!isRegular && !isHovered) || isCovered) return null;
            return (
              <text
                key={`${pt.label}-${idx}`}
                x={getX(idx)}
                y={chartH - 6}
                textAnchor="middle"
                fill={isHovered ? PALETTE.foreground : CHART_LABEL_COLOR}
                fontSize="12"
                fontWeight={isHovered ? "500" : "400"}
                className="tabular-nums"
                pointerEvents="none"
              >
                {pt.label}
              </text>
            );
          })}

          {/* Zone de survol : souris ou doigt */}
          {hasPoints && (
            <rect
              x={padLeft}
              y={0}
              width={plotW}
              height={chartH}
              fill="transparent"
              className="cursor-crosshair"
              {...scrub.bind}
            />
          )}
        </svg>
      </div>

      {/* Legend */}
      <div className="flex shrink-0 flex-wrap items-center gap-5 pt-1">
        <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
          <span
            aria-hidden="true"
            className="h-2.5 w-2.5 rounded-full bg-brand-blue"
          />
          <span>Valorisation</span>
        </div>
        <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
          <span
            aria-hidden="true"
            className="h-2.5 w-2.5 rounded-full bg-[#a163f0]"
          />
          <span>Capital investi</span>
        </div>
        <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
          <span aria-hidden="true" className="flex items-center gap-[3px]">
            <span className="h-[2.5px] w-[2.5px] rounded-full bg-white/40" />
            <span className="h-[2.5px] w-[2.5px] rounded-full bg-white/40" />
            <span className="h-[2.5px] w-[2.5px] rounded-full bg-white/40" />
          </span>
          <span>Niveau initial</span>
        </div>
      </div>
    </section>
  );
}
