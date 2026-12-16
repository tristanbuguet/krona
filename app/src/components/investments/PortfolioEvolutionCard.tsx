"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { formatEuro, formatPercent } from "@/lib/format";
import { buildSmoothPath } from "@/lib/svgCharts";
import type {
  InvestmentsComputedData,
  PortfolioRangeKey,
} from "@/lib/financeTypes";
import { CHART_TRANSITION } from "@/lib/chartMotion";
import { TrendTriangle } from "@/components/ui/TrendTriangle";
import { SegmentedControl } from "@/components/ui/SegmentedControl";

interface PortfolioEvolutionCardProps {
  data: InvestmentsComputedData;
}

const PORTFOLIO_RANGE_OPTIONS: { key: PortfolioRangeKey; label: string }[] = [
  { key: "1m", label: "1 mois" },
  { key: "6m", label: "6 mois" },
  { key: "1a", label: "1 an" },
  { key: "max", label: "Max" },
];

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
  const [range, setRange] = useState<PortfolioRangeKey>("1a");
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [chartSize, setChartSize] = useState({ width: 620, height: 290 });
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const clipId = useId();
  const areaGradId = useId();
  const animKey = `${data.key}-${range}`;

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

    const rawRange = rawMax - rawMin;
    const effectiveSpan = Math.max(rawRange, Math.max(rawMax * 0.16, 12));
    const paddedMin = Math.max(0, rawMin - effectiveSpan * 0.12);
    const paddedMax = rawMax + effectiveSpan * 0.12;
    const targetInterval = Math.max((paddedMax - paddedMin) / 3, 1);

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
    step = Math.max(1, step);

    let minRounded = Math.max(0, Math.floor(paddedMin / step) * step);
    let maxRounded = minRounded + step * 3;
    if (maxRounded < rawMax + effectiveSpan * 0.04) {
      const nextIdx = niceMultipliers.findIndex((m) => magnitude * m > step);
      step = nextIdx !== -1 ? magnitude * niceMultipliers[nextIdx] : step * 2;
      minRounded = Math.max(0, Math.floor(paddedMin / step) * step);
      maxRounded = minRounded + step * 3;
    }

    const ticks = [0, 1, 2, 3].map((i) => Math.round(minRounded + step * i));

    return { minVal: minRounded, maxVal: maxRounded, yTicks: ticks };
  }, [points, hasPoints]);

  const getY = (val: number) =>
    padTop +
    plotH -
    ((val - minVal) / Math.max(maxVal - minVal, 1)) * plotH;

  const getX = (idx: number) =>
    padLeft +
    (idx / Math.max(points.length - 1, 1)) * plotW;

  const valCoords = points.map((pt, idx) => ({
    x: getX(idx),
    y: getY(pt.value),
  }));
  const invCoords = points.map((pt, idx) => ({
    x: getX(idx),
    y: getY(pt.invested),
  }));

  const valPath = buildSmoothPath(valCoords);
  const invPath = buildSmoothPath(invCoords);

  const firstCoord = valCoords[0];
  const lastCoord = valCoords[valCoords.length - 1];
  const areaPath =
    valCoords.length > 1
      ? `${valPath} L ${lastCoord.x.toFixed(2)} ${padTop + plotH} L ${firstCoord.x.toFixed(2)} ${padTop + plotH} Z`
      : "";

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

  const slotWidth = plotW / Math.max(points.length - 1, 1);

  return (
    <section
      aria-label="Évolution du portefeuille"
      className="flex flex-col gap-5 rounded-[18px] border border-line bg-surface p-6 sm:p-7"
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
            setHoveredIdx(null);
          }}
          ariaLabel="Période du portefeuille"
        />
      </div>

      {/* Headline inline valuation (updated on hover without layout shift) */}
      <div className="flex shrink-0 items-baseline justify-between gap-3">
        <div className="flex items-baseline gap-2.5 min-w-0 flex-1">
          <p className="shrink-0 font-serif text-[38px] sm:text-[42px] font-semibold leading-none tracking-tight text-foreground tabular-nums">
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
          <span className="text-[#3a3a3d]">·</span>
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

      {/* SVG Area + Capital Invested Curve matching CashflowCard proportions */}
      <div
        ref={chartContainerRef}
        className="relative aspect-[620/220] min-h-[214px] w-full flex-1"
        onMouseLeave={() => setHoveredIdx(null)}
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
                key={`clip-${animKey}`}
                x={padLeft - 8}
                y={0}
                height={chartH}
                initial={{ width: 0 }}
                animate={{ width: plotW + 16 }}
                transition={CHART_TRANSITION}
              />
            </clipPath>
            <linearGradient
              id={areaGradId}
              x1="0"
              y1="0"
              x2="0"
              y2="1"
            >
              <stop offset="0%" stopColor="#4566ff" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#4566ff" stopOpacity="0.01" />
            </linearGradient>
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

          {/* Starting valuation horizontal reference line (round dots) */}
          {basePoint && (
            <line
              x1={padLeft}
              y1={getY(basePoint.value)}
              x2={chartW - padRight}
              y2={getY(basePoint.value)}
              stroke="rgba(255,255,255,0.28)"
              strokeDasharray="0.1 5.5"
              strokeLinecap="round"
              strokeWidth="1.5"
              pointerEvents="none"
            />
          )}

          {/* Clipped synchronized curves & endpoint indicators */}
          <g clipPath={`url(#${clipId})`} pointerEvents="none">
            {/* Area fill under valorisation curve */}
            {areaPath && (
              <path d={areaPath} fill={`url(#${areaGradId})`} />
            )}

            {/* Secondary subtle round-dotted curve: Capital investi */}
            <path
              d={invPath}
              fill="none"
              stroke="#a163f0"
              strokeOpacity="0.8"
              strokeWidth="1.75"
              strokeDasharray="0.1 5.5"
              strokeLinecap="round"
            />

            {/* Primary curve: Valorisation */}
            <path
              d={valPath}
              fill="none"
              stroke="#4566ff"
              strokeWidth="2.25"
              strokeLinecap="round"
            />

            {/* Active point indicators (latest by default, or hovered point) */}
            {(() => {
              const targetIdx =
                hoveredIdx !== null ? hoveredIdx : points.length - 1;
              const vPt = valCoords[targetIdx];
              const iPt = invCoords[targetIdx];
              if (!vPt || !iPt) return null;
              return (
                <g>
                  {hoveredIdx !== null && (
                    <circle
                      cx={iPt.x}
                      cy={iPt.y}
                      r="3.25"
                      fill="#a163f0"
                      stroke="#121214"
                      strokeWidth="1.5"
                    />
                  )}
                  <circle
                    cx={vPt.x}
                    cy={vPt.y}
                    r="6.5"
                    fill="#4566ff"
                    fillOpacity="0.25"
                  />
                  <circle
                    cx={vPt.x}
                    cy={vPt.y}
                    r="3.5"
                    fill="#9eb2ff"
                    stroke="#121214"
                    strokeWidth="1.5"
                  />
                </g>
              );
            })()}
          </g>

          {/* Hover vertical hairline */}
          {hoveredIdx !== null && valCoords[hoveredIdx] && (
            <line
              x1={valCoords[hoveredIdx].x}
              y1={padTop}
              x2={valCoords[hoveredIdx].x}
              y2={padTop + plotH}
              stroke="rgba(255,255,255,0.16)"
              strokeWidth="1"
              pointerEvents="none"
            />
          )}

          {/* X-axis labels & invisible hover columns */}
          {points.map((pt, idx) => {
            const cx = getX(idx);
            const isHovered = hoveredIdx === idx;
            const colX =
              idx === 0
                ? padLeft
                : cx - slotWidth / 2;
            const colW =
              idx === 0 || idx === points.length - 1
                ? slotWidth / 2
                : slotWidth;

            return (
              <g
                key={pt.label}
                onMouseEnter={() => setHoveredIdx(idx)}
                className="cursor-crosshair"
              >
                <rect
                  x={colX}
                  y={padTop}
                  width={Math.max(colW, 12)}
                  height={plotH + padBottom}
                  fill="transparent"
                />
                <text
                  x={cx}
                  y={chartH - 6}
                  textAnchor="middle"
                  fill={isHovered ? "#f5f5f5" : "#858589"}
                  fontSize="11"
                  fontWeight={isHovered ? "500" : "400"}
                  className="tabular-nums"
                >
                  {pt.label}
                </text>
              </g>
            );
          })}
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
