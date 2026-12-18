"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { formatEuro, formatMonthLabel } from "@/lib/format";
import type { OperationsComputedMeta } from "@/lib/financeTypes";
import { buildSmoothPath } from "@/lib/svgCharts";
import { computeNiceScale, formatAxisEuroTicks } from "@/lib/chartScale";
import { CHART_TRANSITION } from "@/lib/chartMotion";
import { TrendTriangle } from "@/components/ui/TrendTriangle";
import { usePeriod } from "@/components/PeriodProvider";

interface SpendingPaceCardProps {
  meta: OperationsComputedMeta;
}

const CHART_H = 220;
const PAD_LEFT = 52;
const PAD_RIGHT = 14;
const PAD_TOP = 14;
const PAD_BOTTOM = 28;

const SPEND_COLOR = "#ff6908";
const PREVIOUS_COLOR = "#858589";

function monthName(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  if (!y || !m) return "";
  return new Intl.DateTimeFormat("fr-FR", { month: "long" }).format(new Date(y, m - 1, 1));
}

/**
 * Rythme de dépenses : cumul du mois affiché contre le mois précédent, jour par jour,
 * avec le plafond en repère. Même grammaire visuelle que Cashflow et Évolution du portefeuille.
 */
export function SpendingPaceCard({ meta }: SpendingPaceCardProps) {
  const { current, previous, previousLabel, ceiling } = meta.spendingPace;
  const { selectedMonth } = usePeriod();
  const [hoveredDay, setHoveredDay] = useState<number | null>(null);
  const [chartW, setChartW] = useState(620);
  const containerRef = useRef<HTMLDivElement>(null);
  const clipId = useId();
  const areaGradId = useId();

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const width = Math.round(el.getBoundingClientRect().width);
      if (width > 0) setChartW(width);
    };
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const days = Math.max(meta.daysInMonth, previous.length, 1);
  const lastDay = current.length;
  const spentToDate = current[lastDay - 1] ?? 0;
  const hasData = current.some((v) => v > 0) || previous.some((v) => v > 0);
  const currentMonthName = monthName(selectedMonth);
  const animKey = `${selectedMonth}-${lastDay}-${Math.round(spentToDate)}`;

  const scale = useMemo(() => {
    const rawMax = Math.max(...current, ...previous, ceiling ?? 0, 100);
    return computeNiceScale(0, rawMax, { maxIntervals: 4, headroom: 0.08 });
  }, [current, previous, ceiling]);
  const yLabels = formatAxisEuroTicks(scale.ticks);

  const plotW = Math.max(chartW - PAD_LEFT - PAD_RIGHT, 40);
  const plotH = CHART_H - PAD_TOP - PAD_BOTTOM;
  const xOf = (day: number) => PAD_LEFT + ((day - 1) / Math.max(days - 1, 1)) * plotW;
  const yOf = (val: number) =>
    PAD_TOP + plotH - ((val - scale.min) / Math.max(scale.max - scale.min, 1)) * plotH;

  const currentCoords = current.map((v, i) => ({ x: xOf(i + 1), y: yOf(v) }));
  const previousCoords = previous.map((v, i) => ({ x: xOf(i + 1), y: yOf(v) }));
  const currentPath = buildSmoothPath(currentCoords);
  const previousPath = buildSmoothPath(previousCoords);
  const firstCoord = currentCoords[0];
  const lastCoord = currentCoords[currentCoords.length - 1];
  const areaPath =
    currentCoords.length > 1
      ? `${currentPath} L ${lastCoord.x.toFixed(2)} ${PAD_TOP + plotH} L ${firstCoord.x.toFixed(2)} ${PAD_TOP + plotH} Z`
      : "";

  // Jour mis en avant : survolé, sinon le dernier jour connu du mois affiché.
  const focusDay = hoveredDay ?? lastDay;
  const focusCurrent = focusDay >= 1 && focusDay <= lastDay ? current[focusDay - 1] : null;
  const focusPrevious =
    focusDay >= 1 && focusDay <= previous.length ? previous[focusDay - 1] : null;

  // Au-delà d'aujourd'hui, seul le mois précédent a une valeur : on l'affiche en titre.
  const headlineValue = focusCurrent ?? focusPrevious ?? 0;
  const headlineLabel =
    focusCurrent !== null
      ? `au ${focusDay} ${currentMonthName}`
      : `${previousLabel} · au ${focusDay}`;
  const gap = focusCurrent !== null && focusPrevious !== null ? focusCurrent - focusPrevious : null;
  const isFaster = gap !== null && gap > 0;

  const baseTicks = Array.from(new Set([1, 5, 10, 15, 20, 25, days])).filter((d) => d <= days);
  const xTicks =
    hoveredDay === null
      ? baseTicks
      : [...baseTicks.filter((d) => Math.abs(d - hoveredDay) > 2), hoveredDay];
  const slot = plotW / Math.max(days - 1, 1);

  return (
    <section
      aria-label="Rythme de dépenses"
      className="flex flex-col gap-5 rounded-[18px] border border-line bg-surface p-6 sm:p-7"
    >
      <div className="space-y-1">
        <h2 className="text-[17px] font-semibold tracking-tight text-foreground">
          Rythme de dépenses
        </h2>
        <p className="text-[14px] text-muted-foreground">
          Dépenses cumulées jour par jour, comparées au mois précédent
        </p>
      </div>

      {/* Chiffre du jour mis en avant, mis à jour au survol sans décalage */}
      <div className="flex items-baseline justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-baseline gap-2.5">
          <p className="shrink-0 font-serif text-[38px] font-semibold leading-none tracking-tight text-foreground tabular-nums sm:text-[42px]">
            {formatEuro(headlineValue)}
          </p>
          {gap !== null && previous.length > 0 && (
            <span
              className={`inline-flex shrink-0 items-center gap-1 text-[14px] font-medium tabular-nums ${
                isFaster ? "text-negative" : "text-positive"
              }`}
            >
              <TrendTriangle direction={isFaster ? "up" : "down"} />
              <span>{formatEuro(Math.abs(gap))}</span>
            </span>
          )}
          <span className="truncate text-[14px] text-muted-foreground tabular-nums">
            · {headlineLabel}
          </span>
        </div>

        <div className="hidden shrink-0 items-center gap-3 text-[13px] text-muted-foreground tabular-nums sm:flex">
          {focusPrevious !== null && focusCurrent !== null && (
            <span>
              {previousLabel}{" "}
              <strong className="font-medium text-foreground">{formatEuro(focusPrevious)}</strong>
            </span>
          )}
          {focusPrevious !== null && focusCurrent !== null && ceiling !== null && (
            <span className="text-[#3a3a3d]">·</span>
          )}
          {ceiling !== null && (
            <span>
              Plafond{" "}
              <strong className="font-medium text-foreground">{formatEuro(ceiling)}</strong>
            </span>
          )}
        </div>
      </div>

      <div
        ref={containerRef}
        className="relative w-full"
        onMouseLeave={() => setHoveredDay(null)}
      >
        {!hasData && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
            <span className="rounded-[8px] border border-line bg-surface-raised/90 px-3.5 py-2 text-[13px] text-subtle">
              Aucune dépense sur ce mois ni le précédent.
            </span>
          </div>
        )}
        <svg
          viewBox={`0 0 ${chartW} ${CHART_H}`}
          className="h-auto w-full overflow-visible"
          role="img"
          aria-label={`Dépenses cumulées : ${formatEuro(spentToDate)} au ${lastDay} ${currentMonthName}`}
        >
          <defs>
            <clipPath id={clipId}>
              <motion.rect
                key={`clip-${animKey}`}
                x={PAD_LEFT - 8}
                y={0}
                height={CHART_H}
                initial={{ width: 0 }}
                animate={{ width: plotW + 16 }}
                transition={CHART_TRANSITION}
              />
            </clipPath>
            <linearGradient id={areaGradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={SPEND_COLOR} stopOpacity="0.22" />
              <stop offset="100%" stopColor={SPEND_COLOR} stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {/* Graduations en pointillés ronds */}
          {scale.ticks.map((tick, idx) => {
            const y = yOf(tick);
            return (
              <g key={tick}>
                <line
                  x1={PAD_LEFT}
                  y1={y}
                  x2={chartW - PAD_RIGHT}
                  y2={y}
                  stroke="#2a2a2e"
                  strokeDasharray="0.1 6"
                  strokeLinecap="round"
                  strokeWidth="1.5"
                />
                <text
                  x={PAD_LEFT - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  fill="#858589"
                  fontSize="10.5"
                  className="tabular-nums"
                >
                  {yLabels[idx]}
                </text>
              </g>
            );
          })}

          {/* Plafond : repère horizontal, comme le niveau initial du portefeuille */}
          {ceiling !== null && ceiling <= scale.max && (
            <line
              x1={PAD_LEFT}
              y1={yOf(ceiling)}
              x2={chartW - PAD_RIGHT}
              y2={yOf(ceiling)}
              stroke="rgba(255,255,255,0.28)"
              strokeDasharray="0.1 5.5"
              strokeLinecap="round"
              strokeWidth="1.5"
              pointerEvents="none"
            />
          )}

          <g clipPath={`url(#${clipId})`} pointerEvents="none">
            {areaPath && <path d={areaPath} fill={`url(#${areaGradId})`} />}

            {/* Mois précédent : courbe secondaire grise, le pointillé reste réservé au plafond */}
            {previousPath && (
              <path
                d={previousPath}
                fill="none"
                stroke={PREVIOUS_COLOR}
                strokeOpacity="0.55"
                strokeWidth="1.75"
                strokeLinecap="round"
              />
            )}

            {/* Mois affiché */}
            {currentPath && (
              <path
                d={currentPath}
                fill="none"
                stroke={SPEND_COLOR}
                strokeWidth="2.25"
                strokeLinecap="round"
              />
            )}

            {hoveredDay !== null && focusPrevious !== null && previousCoords[focusDay - 1] && (
              <circle
                cx={previousCoords[focusDay - 1].x}
                cy={previousCoords[focusDay - 1].y}
                r="3.25"
                fill={PREVIOUS_COLOR}
                stroke="#121214"
                strokeWidth="1.5"
              />
            )}
            {focusCurrent !== null && currentCoords[focusDay - 1] && (
              <g>
                <circle
                  cx={currentCoords[focusDay - 1].x}
                  cy={currentCoords[focusDay - 1].y}
                  r="6.5"
                  fill={SPEND_COLOR}
                  fillOpacity="0.25"
                />
                <circle
                  cx={currentCoords[focusDay - 1].x}
                  cy={currentCoords[focusDay - 1].y}
                  r="3.5"
                  fill="#ffa36b"
                  stroke="#121214"
                  strokeWidth="1.5"
                />
              </g>
            )}
          </g>

          {/* Trait vertical du jour survolé */}
          {hoveredDay !== null && (
            <line
              x1={xOf(hoveredDay)}
              y1={PAD_TOP}
              x2={xOf(hoveredDay)}
              y2={PAD_TOP + plotH}
              stroke="rgba(255,255,255,0.16)"
              strokeWidth="1"
              pointerEvents="none"
            />
          )}

          {xTicks.map((day) => {
            const isHovered = hoveredDay === day;
            return (
              <text
                key={day}
                x={xOf(day)}
                y={CHART_H - 6}
                textAnchor="middle"
                fill={isHovered ? "#f5f5f5" : "#858589"}
                fontSize="11"
                fontWeight={isHovered ? "500" : "400"}
                className="tabular-nums"
              >
                {day}
              </text>
            );
          })}

          {/* Zones de survol, une par jour */}
          {hasData &&
            Array.from({ length: days }).map((_, idx) => {
              const day = idx + 1;
              const x = day === 1 ? PAD_LEFT : xOf(day) - slot / 2;
              const w = day === 1 || day === days ? slot / 2 : slot;
              return (
                <rect
                  key={day}
                  x={x}
                  y={PAD_TOP}
                  width={Math.max(w, 4)}
                  height={plotH + PAD_BOTTOM}
                  fill="transparent"
                  className="cursor-crosshair"
                  onMouseEnter={() => setHoveredDay(day)}
                />
              );
            })}
        </svg>
      </div>

      <div className="flex flex-wrap items-center gap-5 pt-1">
        <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
          <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-negative" />
          <span>{formatMonthLabel(selectedMonth)}</span>
        </div>
        {previous.length > 0 && (
          <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-[#858589]" />
            <span>{previousLabel}</span>
          </div>
        )}
        {ceiling !== null && (
          <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
            <span aria-hidden="true" className="flex items-center gap-[3px]">
              <span className="h-[2.5px] w-[2.5px] rounded-full bg-white/40" />
              <span className="h-[2.5px] w-[2.5px] rounded-full bg-white/40" />
              <span className="h-[2.5px] w-[2.5px] rounded-full bg-white/40" />
            </span>
            <span>Plafond</span>
          </div>
        )}
      </div>
    </section>
  );
}
