"use client";

import { KPI_ROW_CLASS } from "@/lib/responsive";
import { useEntryAnimation } from "@/components/ui/useEntryAnimation";
import { useId, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Landmark, TrendingUp, TrendingDown, Layers, Activity } from "lucide-react";
import { formatEuro, formatPercent } from "@/lib/format";
import { AnimatedEuro } from "@/components/ui/AnimatedEuro";
import { SplitPath } from "@/components/ui/ChartScrub";
import { buildSmoothPath } from "@/lib/svgCharts";
import type { InvestmentsComputedData } from "@/lib/financeTypes";
import { BLUR_SWAP_TRANSITION, CHART_SWEEP_CLIP, CHART_TRANSITION } from "@/lib/chartMotion";
import { useSettings } from "@/components/SettingsProvider";
import { TrendTriangle } from "@/components/ui/TrendTriangle";
import { PALETTE } from "@/lib/palette";

interface InvestmentsKpiRowProps {
  data: InvestmentsComputedData;
}

export function InvestmentsKpiRow({ data }: InvestmentsKpiRowProps) {
  const entry = useEntryAnimation();
  const perfGradId = useId();
  const { settings } = useSettings();
  const [hoveredEnvelope, setHoveredEnvelope] = useState<string | null>(null);
  const [hoveredGainIdx, setHoveredGainIdx] = useState<number | null>(null);
  const [hoveredPerfIdx, setHoveredPerfIdx] = useState<number | null>(null);

  const {
    patrimoineInvesti,
    plusValueLatente,
    capitalInvesti,
    performance30j,
    envelopes: envelopeSegments,
  } = data;

  const activeEnvelope =
    hoveredEnvelope !== null
      ? envelopeSegments.find((e) => e.id === hoveredEnvelope) ?? null
      : null;
  const envelopesSubtitle =
    envelopeSegments.length > 0
      ? envelopeSegments.map((e) => e.label).join(" + ")
      : "Aucune enveloppe active";

  // 2. Latent gain 12-month histogram (safe for empty or negative values)
  const hasGainHistory = plusValueLatente.history.length > 0;
  const maxGainHistory = Math.max(
    ...plusValueLatente.history.map((h) => Math.abs(h.value)),
    1
  );
  const hoveredGainPoint =
    hoveredGainIdx !== null
      ? plusValueLatente.history[hoveredGainIdx] ?? null
      : null;

  // 4. 30d performance smooth sparkline
  const sparkHeight = 36;
  const sparkPadY = 6;
  const perfValues = performance30j.sparkline.map((p) => p.value);
  const hasPerfSparkline = perfValues.length > 0;
  const rawMinPerf = hasPerfSparkline ? Math.min(...perfValues) : 0;
  const rawMaxPerf = hasPerfSparkline ? Math.max(...perfValues) : 100;
  const perfPad = Math.max((rawMaxPerf - rawMinPerf) * 0.18, rawMaxPerf * 0.01, 0.5);
  const minPerf = rawMinPerf - perfPad;
  const maxPerf = rawMaxPerf + perfPad;

  const perfPoints = performance30j.sparkline.map((pt, idx) => {
    const x =
      (idx / Math.max(performance30j.sparkline.length - 1, 1)) * 98.5;
    const norm = (pt.value - minPerf) / Math.max(maxPerf - minPerf, 1);
    const y = sparkHeight - sparkPadY - norm * (sparkHeight - sparkPadY * 2);
    return { x, y, ...pt };
  });
  const perfPath = buildSmoothPath(perfPoints);
  const firstPerfPoint = perfPoints[0];
  const basePerfYPct = firstPerfPoint
    ? (firstPerfPoint.y / sparkHeight) * 100
    : 50;
  const lastPerfPoint = perfPoints[perfPoints.length - 1];
  const activePerfPoint =
    hoveredPerfIdx !== null ? perfPoints[hoveredPerfIdx] ?? null : null;
  const displayPerfPoint = activePerfPoint ?? lastPerfPoint;
  const displayPerfYPct = displayPerfPoint
    ? (displayPerfPoint.y / sparkHeight) * 100
    : 50;
  const perfPositive = performance30j.percent >= 0;
  const perfAccent = perfPositive ? PALETTE.positive : PALETTE.negative;

  return (
    <section
      aria-label="Indicateurs clés d'investissement"
      className={`${KPI_ROW_CLASS} xl:grid-cols-4`}
    >
      {/* 1. Patrimoine investi */}
      <article
        onMouseLeave={() => setHoveredEnvelope(null)}
        className="group flex flex-col justify-between gap-5 rounded-[18px] border border-line bg-surface p-5 sm:p-6 sm:min-h-[218px] xl:min-h-[222px]"
      >
        <div className="flex h-7 items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Landmark className="h-[17px] w-[17px] shrink-0 text-subtle stroke-[1.75]" />
            <h2 className="truncate text-[15px] font-normal text-muted-foreground">
              Patrimoine investi
            </h2>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-[5px] bg-control px-2.5 py-1 text-[13px] font-medium text-foreground tabular-nums">
            <TrendTriangle
              direction={
                patrimoineInvesti.yearlyDelta.startsWith("-") ? "down" : "up"
              }
              className={
                patrimoineInvesti.yearlyDelta.startsWith("-")
                  ? "h-2 w-2 text-negative"
                  : "h-2 w-2 text-positive"
              }
            />
            {patrimoineInvesti.yearlyDelta.replace(/^[+-]/, "")}
          </span>
        </div>

        <div className="space-y-1">
          <p className="font-serif text-[36px] xl:text-[40px] font-semibold leading-[1.1] tracking-tight text-foreground tabular-nums">
            <AnimatedEuro value={patrimoineInvesti.value} />
          </p>
          <div className="relative h-5 overflow-hidden">
            <AnimatePresence mode="popLayout" initial={false}>
              {activeEnvelope ? (
                <motion.div
                  key={activeEnvelope.id}
                  initial={{ opacity: 0, y: 5, filter: "blur(6px)" }}
                  animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                  exit={{ opacity: 0, y: -5, filter: "blur(6px)" }}
                  transition={BLUR_SWAP_TRANSITION}
                  className="flex h-5 items-center gap-1.5 text-[14px] leading-5 whitespace-nowrap"
                >
                  <span
                    aria-hidden="true"
                    style={{ backgroundColor: activeEnvelope.color }}
                    className="h-2 w-2 shrink-0 rounded-full"
                  />
                  <span className="font-medium text-foreground tabular-nums">
                    {formatEuro(activeEnvelope.amount)}
                  </span>
                  <span className="truncate text-muted-foreground tabular-nums">
                    {activeEnvelope.label} · {activeEnvelope.sharePct} %
                  </span>
                </motion.div>
              ) : (
                <motion.p
                  key="default-envelopes"
                  initial={{ opacity: 0, y: 5, filter: "blur(6px)" }}
                  animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                  exit={{ opacity: 0, y: -5, filter: "blur(6px)" }}
                  transition={BLUR_SWAP_TRANSITION}
                  className="h-5 truncate text-[14px] leading-5 text-muted-foreground"
                >
                  {envelopesSubtitle}
                </motion.p>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Multi-envelope segmented bar over subtle diagonal-hatched track */}
        <div className="relative flex h-9 items-center">
          <div
            role="img"
            aria-label="Répartition par enveloppe d'investissement"
            className="relative flex h-[16px] w-full items-center gap-[3px] overflow-hidden rounded-[5px]"
          >
            <div
              aria-hidden="true"
              className="bg-diagonal-hatch pointer-events-none absolute inset-0 rounded-[5px]"
            />
            {envelopeSegments.length > 0 && (
              <motion.div
                key={data.key}
                initial={entry ? { scaleX: 0 } : false}
                animate={{ scaleX: 1 }}
                transition={CHART_TRANSITION}
                className="relative z-10 flex h-full w-full origin-left items-center gap-[3px] bg-surface"
              >
                {envelopeSegments.map((seg) => {
                  const isHovered = hoveredEnvelope === seg.id;
                  const isDimmed = hoveredEnvelope !== null && !isHovered;
                  return (
                    <div
                      key={seg.id}
                      onMouseEnter={() => setHoveredEnvelope(seg.id)}
                    onPointerDown={() => setHoveredEnvelope(seg.id)}
                      style={{
                        flex: `${Math.max(seg.amount, 1)} 1 0%`,
                        backgroundColor: seg.color,
                      }}
                      className={`h-full cursor-pointer rounded-[5px] transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        isHovered
                          ? "brightness-115"
                          : isDimmed
                            ? "opacity-55"
                            : ""
                      }`}
                    />
                  );
                })}
              </motion.div>
            )}
          </div>
        </div>
      </article>

      {/* 2. Plus-value latente */}
      <article
        onMouseLeave={() => setHoveredGainIdx(null)}
        className="group flex flex-col justify-between gap-5 rounded-[18px] border border-line bg-surface p-5 sm:p-6 sm:min-h-[218px] xl:min-h-[222px]"
      >
        <div className="flex h-7 items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {plusValueLatente.value >= 0 ? (
              <TrendingUp className="h-[17px] w-[17px] shrink-0 text-subtle stroke-[1.75]" />
            ) : (
              <TrendingDown className="h-[17px] w-[17px] shrink-0 text-subtle stroke-[1.75]" />
            )}
            <h2 className="truncate text-[15px] font-normal text-muted-foreground">
              {plusValueLatente.value >= 0 ? "Plus-value latente" : "Moins-value latente"}
            </h2>
          </div>
          <span
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-[5px] bg-control px-2.5 py-1 text-[13px] font-medium tabular-nums ${
              plusValueLatente.percent >= 0
                ? "text-positive"
                : "text-negative"
            }`}
          >
            <TrendTriangle
              direction={plusValueLatente.percent >= 0 ? "up" : "down"}
            />
            <span>{formatPercent(Math.abs(plusValueLatente.percent), 1)}</span>
          </span>
        </div>

        <div className="space-y-1">
          <p className="flex items-baseline gap-2 font-serif text-[36px] xl:text-[40px] font-semibold leading-[1.1] tracking-tight text-foreground tabular-nums">
            <TrendTriangle
              direction={plusValueLatente.value >= 0 ? "up" : "down"}
              className={`h-3 w-3 self-center ${
                plusValueLatente.value >= 0 ? "text-positive" : "text-negative"
              }`}
            />
            <AnimatedEuro value={plusValueLatente.value} signed />
          </p>
          <div className="relative h-5 overflow-hidden">
            <AnimatePresence mode="popLayout" initial={false}>
              {hoveredGainPoint ? (
                <motion.div
                  key={hoveredGainPoint.month}
                  initial={{ opacity: 0, y: 5, filter: "blur(6px)" }}
                  animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                  exit={{ opacity: 0, y: -5, filter: "blur(6px)" }}
                  transition={BLUR_SWAP_TRANSITION}
                  className="flex h-5 items-center gap-1.5 text-[14px] leading-5 whitespace-nowrap"
                >
                  <span
                    className={`inline-flex items-center gap-1 font-medium tabular-nums ${
                      hoveredGainPoint.value >= 0
                        ? "text-positive"
                        : "text-negative"
                    }`}
                  >
                    <TrendTriangle
                      direction={hoveredGainPoint.value >= 0 ? "up" : "down"}
                    />
                    <span>{formatEuro(hoveredGainPoint.value)}</span>
                  </span>
                  <span className="text-muted-foreground">
                    · {hoveredGainPoint.month}
                  </span>
                </motion.div>
              ) : (
                <motion.p
                  key="default-gain"
                  initial={{ opacity: 0, y: 5, filter: "blur(6px)" }}
                  animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                  exit={{ opacity: 0, y: -5, filter: "blur(6px)" }}
                  transition={BLUR_SWAP_TRANSITION}
                  className="h-5 truncate text-[14px] leading-5 text-muted-foreground"
                >
                  Sur le capital investi
                </motion.p>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* 24-point dense latent gain progression bars */}
        <div className="h-9 w-full pt-1">
          {!hasGainHistory ? (
            <div className="flex h-full items-center">
              <div className="h-[2px] w-full bg-[radial-gradient(circle,rgba(255,255,255,0.14)_1px,transparent_1px)] bg-[length:6px_2px] bg-repeat-x" />
            </div>
          ) : (
            <motion.div
              key={data.key}
              initial={entry ? { scaleY: 0 } : false}
              animate={{ scaleY: 1 }}
              transition={CHART_TRANSITION}
              className="flex h-full w-full origin-bottom items-end justify-between gap-[3px]"
            >
              {plusValueLatente.history.map((pt, idx) => {
                const barHeight = Math.max(
                  6,
                  Math.round((Math.abs(pt.value) / maxGainHistory) * 32)
                );
                const isRecent = idx >= plusValueLatente.history.length - 6;
                const isHovered = hoveredGainIdx === idx;
                const isNegative = pt.value < 0;
                // Comme sur les courbes : les mois après le curseur passent au second plan.
                const isAfter = hoveredGainIdx !== null && idx > hoveredGainIdx;
                return (
                  <div
                    key={pt.month}
                    onMouseEnter={() => setHoveredGainIdx(idx)}
                    onPointerDown={() => setHoveredGainIdx(idx)}
                    className="flex h-full flex-1 cursor-pointer items-end justify-center"
                  >
                    <span
                      style={{
                        height: `${barHeight}px`,
                        transitionDelay: `${idx * 6}ms`,
                      }}
                      className={`w-full origin-bottom rounded-[2px] transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-y-[1.12] ${
                        isAfter
                          ? "bg-control-hover"
                          : isNegative
                          ? isHovered
                            ? "bg-[#ff8533]"
                            : "bg-negative"
                          : isHovered
                            ? "bg-[#34e57d]"
                            : isRecent
                              ? "bg-positive"
                              : "bg-active group-hover:bg-active-hover"
                      }`}
                    />
                  </div>
                );
              })}
            </motion.div>
          )}
        </div>
      </article>

      {/* 3. Capital investi */}
      <article className="group flex flex-col justify-between gap-5 rounded-[18px] border border-line bg-surface p-5 sm:p-6 sm:min-h-[218px] xl:min-h-[222px]">
        <div className="flex h-7 items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Layers className="h-[17px] w-[17px] shrink-0 text-subtle stroke-[1.75]" />
            <h2 className="truncate text-[15px] font-normal text-muted-foreground">
              Capital investi
            </h2>
          </div>
          <span className="inline-flex shrink-0 items-center rounded-[5px] bg-control px-2.5 py-1 text-[13px] font-medium text-foreground tabular-nums">
            {formatEuro(settings.monthlyDcaGoal)} / mois
          </span>
        </div>

        <div className="space-y-1">
          <p className="font-serif text-[36px] xl:text-[40px] font-semibold leading-[1.1] tracking-tight text-foreground tabular-nums">
            <AnimatedEuro value={capitalInvesti.value} />
          </p>
          <p className="h-5 truncate text-[14px] leading-5 text-muted-foreground tabular-nums">
            Versements cumulés · {capitalInvesti.monthsCount} mois
          </p>
        </div>

        {/* Dot-matrix micro-chart with subtle wave illumination on card hover */}
        <div className="h-9 w-full pt-1">
          {capitalInvesti.dotMatrix.length === 0 ? (
            <div className="flex h-full items-center">
              <div className="h-[2px] w-full bg-[radial-gradient(circle,rgba(255,255,255,0.14)_1px,transparent_1px)] bg-[length:6px_2px] bg-repeat-x" />
            </div>
          ) : (
            <motion.div
              key={data.key}
              {...CHART_SWEEP_CLIP}
              initial={entry ? CHART_SWEEP_CLIP.initial : false}
              aria-hidden="true"
              className="flex h-full w-full items-end justify-between gap-[3px]"
            >
              {capitalInvesti.dotMatrix.map((dotsCount, colIdx) => {
                const isHighlighted =
                  colIdx >= capitalInvesti.highlightStart &&
                  colIdx <= capitalInvesti.highlightEnd;
                return (
                  <div
                    key={colIdx}
                    className="flex flex-col-reverse items-center gap-[4px]"
                  >
                    {Array.from({ length: dotsCount }).map((_, dotIdx) => (
                      <span
                        key={dotIdx}
                        style={{
                          transitionDelay: `${colIdx * 10 + dotIdx * 12}ms`,
                        }}
                        className={`h-[5px] w-[5px] rounded-full transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                          isHighlighted
                            ? "bg-[#a163f0] group-hover:scale-125 group-hover:brightness-125"
                            : "bg-active group-hover:bg-active-hover"
                        }`}
                      />
                    ))}
                  </div>
                );
              })}
            </motion.div>
          )}
        </div>
      </article>

      {/* 4. Performance 30j */}
      <article
        onMouseLeave={() => setHoveredPerfIdx(null)}
        className="group flex flex-col justify-between gap-5 rounded-[18px] border border-line bg-surface p-5 sm:p-6 sm:min-h-[218px] xl:min-h-[222px]"
      >
        <div className="flex h-7 items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Activity
              className="h-[17px] w-[17px] shrink-0 text-subtle stroke-[1.75]"
            />
            <h2 className="truncate text-[15px] font-normal text-muted-foreground">
              Performance 30j
            </h2>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-[5px] bg-control px-2.5 py-1 text-[13px] font-medium text-foreground tabular-nums">
            <TrendTriangle
              direction={performance30j.amountDelta >= 0 ? "up" : "down"}
              className={`h-2 w-2 ${
                performance30j.amountDelta >= 0
                  ? "text-positive"
                  : "text-negative"
              }`}
            />
            <span>{formatEuro(performance30j.amountDelta)}</span>
          </span>
        </div>

        <div className="space-y-1">
          <p className="flex items-baseline gap-2 font-serif text-[36px] xl:text-[40px] font-semibold leading-[1.1] tracking-tight text-foreground tabular-nums">
            <TrendTriangle
              direction={perfPositive ? "up" : "down"}
              className={`h-3 w-3 self-center ${
                perfPositive ? "text-positive" : "text-negative"
              }`}
            />
            <span>{formatPercent(Math.abs(performance30j.percent), 1)}</span>
          </p>
          <div className="relative h-5 overflow-hidden">
            <AnimatePresence mode="popLayout" initial={false}>
              {activePerfPoint ? (
                <motion.div
                  key={activePerfPoint.dateLabel}
                  initial={{ opacity: 0, y: 5, filter: "blur(6px)" }}
                  animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                  exit={{ opacity: 0, y: -5, filter: "blur(6px)" }}
                  transition={BLUR_SWAP_TRANSITION}
                  className="flex h-5 items-center gap-1.5 text-[14px] leading-5 whitespace-nowrap"
                >
                  <span className="font-medium text-foreground tabular-nums">
                    {formatEuro(activePerfPoint.value)}
                  </span>
                  <span className="inline-flex items-center text-muted-foreground tabular-nums">
                    <span>· {activePerfPoint.dateLabel} (</span>
                    <span className="inline-flex items-center gap-1">
                      <TrendTriangle
                        direction={
                          activePerfPoint.deltaAmount >= 0 ? "up" : "down"
                        }
                        className={
                          activePerfPoint.deltaAmount >= 0
                            ? "text-positive"
                            : "text-negative"
                        }
                      />
                      <span>
                        {formatEuro(activePerfPoint.deltaAmount)}
                      </span>
                    </span>
                    <span>)</span>
                  </span>
                </motion.div>
              ) : (
                <motion.p
                  key="default-perf30"
                  initial={{ opacity: 0, y: 5, filter: "blur(6px)" }}
                  animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                  exit={{ opacity: 0, y: -5, filter: "blur(6px)" }}
                  transition={BLUR_SWAP_TRANSITION}
                  className="h-5 truncate text-[14px] leading-5 text-muted-foreground"
                >
                  Sur les 30 derniers jours
                </motion.p>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Smooth 30d sparkline with round-dotted baseline + glowing halo dot */}
        <div className="relative flex h-9 w-full items-center">
          {!hasPerfSparkline ? (
            <div className="h-[2px] w-full bg-[radial-gradient(circle,rgba(255,255,255,0.14)_1px,transparent_1px)] bg-[length:6px_2px] bg-repeat-x" />
          ) : (
            <>
              <div
                aria-hidden="true"
                style={{ top: `${basePerfYPct}%` }}
                className="pointer-events-none absolute inset-x-0 -translate-y-1/2 h-[2px] bg-[radial-gradient(circle,rgba(255,255,255,0.22)_1px,transparent_1px)] bg-[length:5px_2px] bg-repeat-x"
              />
              <motion.div
                key={data.key}
                {...CHART_SWEEP_CLIP}
                initial={entry ? CHART_SWEEP_CLIP.initial : false}
                className="relative flex h-full w-full items-center"
              >
                <svg
                  viewBox={`0 0 100 ${sparkHeight}`}
                  preserveAspectRatio="none"
                  className="h-9 w-full overflow-visible opacity-90 transition-opacity duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:opacity-100"
                  aria-hidden="true"
                >
                  <defs>
                    <linearGradient id={perfGradId} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={perfAccent} stopOpacity="0.22" />
                      <stop offset="100%" stopColor={perfAccent} stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  {perfPoints.length > 1 && (
                    <SplitPath
                      d={`${perfPath} L ${lastPerfPoint.x.toFixed(2)} ${sparkHeight} L ${perfPoints[0].x.toFixed(2)} ${sparkHeight} Z`}
                      cursorX={hoveredPerfIdx !== null ? perfPoints[hoveredPerfIdx]?.x ?? null : null}
                      width={100}
                      height={sparkHeight}
                      fill={`url(#${perfGradId})`}
                      dimColor="transparent"
                    />
                  )}
                  <SplitPath
                    d={perfPath}
                    cursorX={hoveredPerfIdx !== null ? perfPoints[hoveredPerfIdx]?.x ?? null : null}
                    width={100}
                    height={sparkHeight}
                    stroke={perfAccent}
                    strokeWidth={2}
                    nonScalingStroke
                  />
                </svg>

                {displayPerfPoint && (
                  <span
                    aria-hidden="true"
                    style={{
                      left: `${displayPerfPoint.x}%`,
                      top: `${displayPerfYPct}%`,
                      backgroundColor: `${perfAccent}40`,
                    }}
                    className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 flex h-3 w-3 items-center justify-center rounded-full transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-150"
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: "#e6fff0" }}
                    />
                  </span>
                )}
              </motion.div>

              <div
                className="absolute inset-0 z-10 grid"
                style={{
                  gridTemplateColumns: `repeat(${Math.max(perfPoints.length, 1)}, minmax(0, 1fr))`,
                }}
              >
                {perfPoints.map((pt, idx) => (
                  <div
                    key={pt.dateLabel}
                    onMouseEnter={() => setHoveredPerfIdx(idx)}
                    onPointerDown={() => setHoveredPerfIdx(idx)}
                    className="h-full w-full cursor-crosshair"
                  />
                ))}
              </div>
            </>
          )}
        </div>
      </article>
    </section>
  );
}
