"use client";

import { useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { formatEuro } from "@/lib/format";
import type { OperationsComputedMeta } from "@/lib/financeTypes";
import { buildSmoothPath } from "@/lib/svgCharts";
import { computeNiceScale, formatAxisEuroTicks } from "@/lib/chartScale";
import { CHART_TRANSITION } from "@/lib/chartMotion";
import { TrendTriangle } from "@/components/ui/TrendTriangle";

interface SpendingPaceCardProps {
  meta: OperationsComputedMeta;
}

const CHART_W = 620;
const CHART_H = 180;
const PAD_LEFT = 46;
const PAD_RIGHT = 10;
const PAD_TOP = 10;
const PAD_BOTTOM = 24;

/**
 * Rythme de dépenses : cumul du mois en cours contre le mois précédent à la même date,
 * avec la ligne du plafond. Répond à « est-ce que je dépense plus vite que d'habitude ? ».
 */
export function SpendingPaceCard({ meta }: SpendingPaceCardProps) {
  const { current, previous, previousLabel, ceiling } = meta.spendingPace;
  const [hoveredDay, setHoveredDay] = useState<number | null>(null);

  const days = Math.max(meta.daysInMonth, previous.length, 1);
  const lastDay = current.length;
  const spentToDate = current[lastDay - 1] ?? 0;
  const previousAtSameDay = previous[Math.min(lastDay, previous.length) - 1] ?? 0;
  const hasData = current.some((v) => v > 0) || previous.some((v) => v > 0);

  const scale = useMemo(() => {
    const rawMax = Math.max(...current, ...previous, ceiling ?? 0, 100);
    return computeNiceScale(0, rawMax, { minIntervals: 2, maxIntervals: 4 });
  }, [current, previous, ceiling]);
  const yLabels = formatAxisEuroTicks(scale.ticks);

  const plotW = CHART_W - PAD_LEFT - PAD_RIGHT;
  const plotH = CHART_H - PAD_TOP - PAD_BOTTOM;
  const xOf = (day: number) => PAD_LEFT + ((day - 1) / Math.max(days - 1, 1)) * plotW;
  const yOf = (val: number) =>
    PAD_TOP + plotH - ((val - scale.min) / Math.max(scale.max - scale.min, 1)) * plotH;

  const currentPath = buildSmoothPath(current.map((v, i) => ({ x: xOf(i + 1), y: yOf(v) })));
  const previousPath = buildSmoothPath(previous.map((v, i) => ({ x: xOf(i + 1), y: yOf(v) })));

  const focusDay = hoveredDay ?? lastDay;
  const focusCurrent = focusDay >= 1 && focusDay <= current.length ? current[focusDay - 1] : null;
  const focusPrevious =
    focusDay >= 1 && focusDay <= previous.length ? previous[focusDay - 1] : null;

  const gap = spentToDate - previousAtSameDay;
  const isFaster = gap > 0;
  const xTicks = [1, Math.round(days / 2), days];

  return (
    <article
      aria-label="Rythme de dépenses"
      className="flex flex-col gap-4 rounded-[18px] border border-line bg-surface p-5 sm:p-6"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h2 className="text-[17px] font-semibold tracking-tight text-foreground">
            Rythme de dépenses
          </h2>
          <div className="relative h-5 overflow-hidden">
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.p
                key={hoveredDay ?? "default"}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.14, ease: "easeOut" }}
                className="h-5 truncate text-[13px] leading-5 text-muted-foreground tabular-nums"
              >
                {hoveredDay !== null ? (
                  <>
                    Au {hoveredDay} :{" "}
                    {focusCurrent !== null && (
                      <span className="font-medium text-foreground">{formatEuro(focusCurrent)}</span>
                    )}
                    {focusCurrent !== null && focusPrevious !== null && " contre "}
                    {focusPrevious !== null && <span>{formatEuro(focusPrevious)} en {previousLabel.toLowerCase()}</span>}
                  </>
                ) : meta.isCurrentMonth && previous.length > 0 ? (
                  <>Au {lastDay} : {formatEuro(spentToDate)} contre {formatEuro(previousAtSameDay)} le mois dernier</>
                ) : (
                  <>Dépenses cumulées sur le mois</>
                )}
              </motion.p>
            </AnimatePresence>
          </div>
        </div>

        {meta.isCurrentMonth && previous.length > 0 && hasData && (
          <span
            className={`inline-flex shrink-0 items-center gap-1 rounded-[8px] bg-control px-2.5 py-1 text-[12px] font-medium tabular-nums ${
              isFaster ? "text-negative" : "text-positive"
            }`}
          >
            <TrendTriangle direction={isFaster ? "up" : "down"} className="h-[7px] w-[7px]" />
            {formatEuro(Math.abs(gap))}
          </span>
        )}
      </div>

      {!hasData ? (
        <div className="flex min-h-[180px] items-center justify-center rounded-[12px] border border-dashed border-line px-4 text-center text-[13px] text-subtle">
          Aucune dépense sur ce mois ni le précédent.
        </div>
      ) : (
        <div className="relative" onMouseLeave={() => setHoveredDay(null)}>
          <svg
            viewBox={`0 0 ${CHART_W} ${CHART_H}`}
            className="h-auto w-full overflow-visible"
            role="img"
            aria-label={`Dépenses cumulées : ${formatEuro(spentToDate)} au ${lastDay}, contre ${formatEuro(previousAtSameDay)} le mois précédent`}
          >
            {/* Graduations */}
            {scale.ticks.map((tick, idx) => (
              <g key={tick}>
                <line
                  x1={PAD_LEFT}
                  x2={CHART_W - PAD_RIGHT}
                  y1={yOf(tick)}
                  y2={yOf(tick)}
                  stroke="#ffffff"
                  strokeOpacity={tick === 0 ? 0.1 : 0.05}
                  strokeDasharray={tick === 0 ? undefined : "2 4"}
                />
                <text
                  x={PAD_LEFT - 8}
                  y={yOf(tick)}
                  textAnchor="end"
                  dominantBaseline="middle"
                  className="fill-[#858589] text-[11px] tabular-nums"
                >
                  {yLabels[idx]}
                </text>
              </g>
            ))}
            {xTicks.map((day) => (
              <text
                key={day}
                x={xOf(day)}
                y={CHART_H - 6}
                textAnchor={day === 1 ? "start" : day === days ? "end" : "middle"}
                className="fill-[#858589] text-[11px] tabular-nums"
              >
                {day}
              </text>
            ))}

            {/* Plafond */}
            {ceiling !== null && ceiling <= scale.max && (
              <g>
                <line
                  x1={PAD_LEFT}
                  x2={CHART_W - PAD_RIGHT}
                  y1={yOf(ceiling)}
                  y2={yOf(ceiling)}
                  stroke="#ff6908"
                  strokeOpacity={0.55}
                  strokeDasharray="4 4"
                />
                <text
                  x={CHART_W - PAD_RIGHT}
                  y={yOf(ceiling) - 6}
                  textAnchor="end"
                  className="fill-[#ff9a5c] text-[11px] tabular-nums"
                >
                  Plafond {formatEuro(ceiling)}
                </text>
              </g>
            )}

            {/* Mois précédent */}
            {previousPath && (
              <path
                d={previousPath}
                fill="none"
                stroke="#6f6f75"
                strokeWidth={1.75}
                strokeDasharray="3 4"
                strokeLinecap="round"
              />
            )}

            {/* Mois en cours */}
            {currentPath && (
              <motion.path
                key={`${current.length}-${spentToDate}`}
                d={currentPath}
                fill="none"
                stroke="#f5f5f5"
                strokeWidth={2.25}
                strokeLinecap="round"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={CHART_TRANSITION}
              />
            )}

            {/* Repère du jour survolé */}
            {focusDay >= 1 && (
              <line
                x1={xOf(focusDay)}
                x2={xOf(focusDay)}
                y1={PAD_TOP}
                y2={PAD_TOP + plotH}
                stroke="#ffffff"
                strokeOpacity={hoveredDay !== null ? 0.15 : 0}
              />
            )}
            {focusCurrent !== null && (
              <circle cx={xOf(focusDay)} cy={yOf(focusCurrent)} r={4} fill="#f5f5f5" stroke="#121214" strokeWidth={2} />
            )}
            {hoveredDay !== null && focusPrevious !== null && (
              <circle cx={xOf(focusDay)} cy={yOf(focusPrevious)} r={3.5} fill="#6f6f75" stroke="#121214" strokeWidth={2} />
            )}

            {/* Zones de survol, une par jour */}
            {Array.from({ length: days }).map((_, idx) => {
              const day = idx + 1;
              const slot = plotW / Math.max(days - 1, 1);
              return (
                <rect
                  key={day}
                  x={xOf(day) - slot / 2}
                  y={PAD_TOP}
                  width={slot}
                  height={plotH}
                  fill="transparent"
                  onMouseEnter={() => setHoveredDay(day)}
                />
              );
            })}
          </svg>

          <div className="mt-2 flex items-center gap-4 text-[12px] text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="h-[2px] w-3.5 rounded-full bg-foreground" />
              Ce mois-ci
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="h-[2px] w-3.5 rounded-full bg-faint" />
              {previousLabel}
            </span>
            {ceiling !== null && (
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="h-[2px] w-3.5 rounded-full bg-negative/60" />
                Plafond
              </span>
            )}
          </div>
        </div>
      )}
    </article>
  );
}
