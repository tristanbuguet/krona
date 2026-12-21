"use client";

import { KPI_ROW_CLASS } from "@/lib/responsive";
import { useEntryAnimation } from "@/components/ui/useEntryAnimation";
import { useId, useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowDownLeft,
  CreditCard,
  Activity,
  TrendingUp,
} from "lucide-react";
import {
  formatDayShort,
  formatEuro,
  formatPercent,
  roundPercentagesTo100,
} from "@/lib/format";
import { AnimatedEuro } from "@/components/ui/AnimatedEuro";
import { SplitPath } from "@/components/ui/ChartScrub";
import { buildSmoothPath } from "@/lib/svgCharts";
import { aggregateCashflow } from "@/lib/cashflowRules";
import { isIncomeCategory } from "@/lib/categories";
import type {
  MonthKey,
  OperationItem,
  OperationsComputedMeta,
} from "@/lib/financeTypes";
import { BLUR_SWAP_TRANSITION, CHART_SWEEP_CLIP, CHART_TRANSITION } from "@/lib/chartMotion";
import { TrendTriangle } from "@/components/ui/TrendTriangle";
import { PALETTE } from "@/lib/palette";

interface OperationsKpiGridProps {
  monthKey: MonthKey;
  operations: OperationItem[];
  meta: OperationsComputedMeta;
}

const INCOME_COLORS = [PALETTE.positive, "#139e42", "#38bdf8", "#a163f0"];

export function OperationsKpiGrid({
  monthKey,
  operations,
  meta,
}: OperationsKpiGridProps) {
  const entry = useEntryAnimation();
  const cashflowGradId = useId();
  const [hoveredIncomeId, setHoveredIncomeId] = useState<string | null>(null);
  const [hoveredWeekIdx, setHoveredWeekIdx] = useState<number | null>(null);
  const [hoveredDayIdx, setHoveredDayIdx] = useState<number | null>(null);
  const [hoveredCashflowIdx, setHoveredCashflowIdx] = useState<number | null>(
    null
  );

  const {
    totalRevenus,
    totalDepenses,
    dailyAverage,
    netCashflow,
    savingsRate,
    incomeSources,
  } = useMemo(() => {
    const activeOps = operations.filter((op) => !op.isExcluded);
    const credits = activeOps.filter(
      (op) => (op.isCredit || op.amount > 0) && isIncomeCategory(op.categoryKey)
    );
    // Même agrégation que le moteur : avoirs par catégorie, crédits « Autre » neutres.
    const { revenus: revSum, depenses: depSum } = aggregateCashflow(activeOps);
    const net = revSum - depSum;
    const rate = revSum > 0 ? (net / revSum) * 100 : 0;

    const sortedCreditsRaw = [...credits].sort(
      (a, b) => Math.abs(b.amount) - Math.abs(a.amount)
    );
    const sharePcts = roundPercentagesTo100(
      sortedCreditsRaw.map((op) => Math.abs(op.amount)),
      0
    );
    const sortedCredits = sortedCreditsRaw.map((op, idx) => ({
      id: op.id,
      label: op.merchant,
      amount: Math.abs(op.amount),
      sharePct: sharePcts[idx] ?? 0,
      color: INCOME_COLORS[idx % INCOME_COLORS.length],
    }));

    return {
      totalRevenus: revSum,
      totalDepenses: depSum,
      dailyAverage: depSum / Math.max(meta.elapsedDays, 1),
      netCashflow: net,
      savingsRate: rate,
      incomeSources: sortedCredits,
    };
  }, [operations, meta.elapsedDays]);

  const hoveredIncome =
    hoveredIncomeId !== null
      ? incomeSources.find((src) => src.id === hoveredIncomeId) ?? null
      : null;

  // Weekly cadence calculations
  const hasWeeklyData = meta.weeklyExpenses.length > 0;
  const maxWeekVal = hasWeeklyData
    ? Math.max(...meta.weeklyExpenses.map((w) => w.amount), 0)
    : 0;
  const maxWeekAmount = Math.max(maxWeekVal, 1);
  const peakWeekIdx =
    maxWeekVal > 0
      ? meta.weeklyExpenses.findIndex((w) => w.amount === maxWeekVal)
      : -1;
  const avgWeekAmount =
    meta.weeklyExpenses.reduce((s, w) => s + w.amount, 0) /
    Math.max(meta.weeklyExpenses.length, 1);
  const avgWeekPct = Math.round((avgWeekAmount / maxWeekAmount) * 100);
  const hoveredWeek =
    hoveredWeekIdx !== null ? meta.weeklyExpenses[hoveredWeekIdx] ?? null : null;

  // Daily spend pulse calculations (softened power scale so one spike does not flatten other days)
  const hasDailyData = meta.dailySpendSeries.length > 0;
  const dailyAmounts = meta.dailySpendSeries.map((d) => d.amount);
  const maxDaily = Math.max(...dailyAmounts, 1);
  const avgDailySeries =
    dailyAmounts.reduce((s, v) => s + v, 0) / Math.max(dailyAmounts.length, 1);
  const avgDailyRatio = avgDailySeries > 0 ? Math.pow(avgDailySeries / maxDaily, 0.45) : 0;
  const avgDailyLinePct = Math.min(
    85,
    Math.max(15, Math.round(avgDailyRatio * 100))
  );
  const hoveredDayItem =
    hoveredDayIdx !== null ? meta.dailySpendSeries[hoveredDayIdx] ?? null : null;

  // Cashflow 6-month sparkline calculations (sync last point with live netCashflow)
  const cashflowSeries = useMemo(() => {
    const base = [...meta.cashflowHistory];
    if (base.length > 0) {
      base[base.length - 1] = {
        ...base[base.length - 1],
        net: Math.round(netCashflow),
      };
    }
    return base;
  }, [meta.cashflowHistory, netCashflow]);

  const hasCashflowSeries = cashflowSeries.length > 0;

  const cfValues = cashflowSeries.map((c) => c.net);
  const rawMinCf = cfValues.length > 0 ? Math.min(...cfValues) : 0;
  const rawMaxCf = cfValues.length > 0 ? Math.max(...cfValues) : 100;
  const cfPad = Math.max((rawMaxCf - rawMinCf) * 0.18, Math.abs(rawMaxCf) * 0.06, 12);
  const minCf = rawMinCf - cfPad;
  const maxCf = rawMaxCf + cfPad;
  const sparkHeight = 36;
  const sparkPadY = 6;

  const cfPoints = cashflowSeries.map((item, idx) => {
    const x = (idx / Math.max(cashflowSeries.length - 1, 1)) * 98.5;
    const norm = (item.net - minCf) / Math.max(maxCf - minCf, 1);
    const y = sparkHeight - sparkPadY - norm * (sparkHeight - sparkPadY * 2);
    return { x, y, ...item };
  });

  const cfPath = buildSmoothPath(cfPoints);
  const avgCf =
    cashflowSeries.reduce((sum, item) => sum + item.net, 0) /
    Math.max(cashflowSeries.length, 1);
  const avgCfNorm = (avgCf - minCf) / Math.max(maxCf - minCf, 1);
  const avgCfY =
    sparkHeight - sparkPadY - avgCfNorm * (sparkHeight - sparkPadY * 2);
  const avgCfYPct = (avgCfY / sparkHeight) * 100;
  const lastCfPoint = cfPoints[cfPoints.length - 1];
  const activeCfPoint =
    hoveredCashflowIdx !== null ? cfPoints[hoveredCashflowIdx] ?? null : null;
  const displayCfPoint = activeCfPoint ?? lastCfPoint;
  const displayCfYPct = displayCfPoint
    ? (displayCfPoint.y / sparkHeight) * 100
    : 50;

  const cashflowPositive = netCashflow >= 0;
  const cashflowAccent = cashflowPositive ? PALETTE.positive : PALETTE.negative;

  return (
    <section
      aria-label="Indicateurs mensuels des opérations"
      className={`${KPI_ROW_CLASS}`}
    >
      {/* 1. Revenus */}
      <article className="group flex flex-col justify-between gap-5 rounded-[18px] border border-line bg-surface p-5 sm:p-6 sm:min-h-[218px] xl:min-h-[222px]">
        <div className="flex h-7 items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <ArrowDownLeft className="h-[17px] w-[17px] shrink-0 text-subtle stroke-[1.75]" />
            <h2 className="truncate text-[15px] font-normal text-muted-foreground">
              Revenus
            </h2>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-[5px] bg-control px-2.5 py-1 text-[13px] font-medium text-foreground tabular-nums">
            <TrendTriangle
              direction={meta.revenusDelta.startsWith("-") ? "down" : "up"}
              className={
                meta.revenusDelta.startsWith("-")
                  ? "h-2 w-2 text-negative"
                  : "h-2 w-2 text-positive"
              }
            />
            {meta.revenusDelta.replace(/^[+-]/, "")}
          </span>
        </div>

        <div className="space-y-1">
          <p className="font-serif text-[36px] xl:text-[40px] font-semibold leading-[1.1] tracking-tight text-foreground tabular-nums">
            <AnimatedEuro value={totalRevenus} />
          </p>
          <div className="relative h-5 overflow-hidden">
            <AnimatePresence mode="popLayout" initial={false}>
              {hoveredIncome ? (
                <motion.div
                  key={hoveredIncome.id}
                  initial={{ opacity: 0, y: 5, filter: "blur(6px)" }}
                  animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                  exit={{ opacity: 0, y: -5, filter: "blur(6px)" }}
                  transition={BLUR_SWAP_TRANSITION}
                  className="flex h-5 items-center gap-1.5 text-[14px] leading-5 whitespace-nowrap"
                >
                  <span
                    aria-hidden="true"
                    style={{ backgroundColor: hoveredIncome.color }}
                    className="h-2 w-2 shrink-0 rounded-full"
                  />
                  <span className="font-medium text-foreground tabular-nums">
                    {formatEuro(hoveredIncome.amount)}
                  </span>
                  <span className="truncate text-muted-foreground tabular-nums">
                    {hoveredIncome.label} · {Math.round(hoveredIncome.sharePct)} %
                  </span>
                </motion.div>
              ) : (
                <motion.div
                  key="default-income"
                  initial={{ opacity: 0, y: 5, filter: "blur(6px)" }}
                  animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                  exit={{ opacity: 0, y: -5, filter: "blur(6px)" }}
                  transition={BLUR_SWAP_TRANSITION}
                  className="flex h-5 items-center gap-1.5 text-[14px] leading-5 whitespace-nowrap"
                >
                  <span className="font-medium text-foreground tabular-nums">
                    {incomeSources.length}{" "}
                    {incomeSources.length > 1 ? "entrées" : "entrée"}
                  </span>
                  <span className="truncate text-muted-foreground">
                    sur le mois
                  </span>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Segmented income sources bar over diagonal-hatched track */}
        <div
          className="relative flex h-9 items-center"
          onMouseLeave={() => setHoveredIncomeId(null)}
        >
          <div
            role="img"
            aria-label="Répartition des sources de revenus"
            className="relative flex h-[16px] w-full items-center gap-[3px] overflow-hidden rounded-[5px]"
          >
            <div
              aria-hidden="true"
              className="bg-diagonal-hatch pointer-events-none absolute inset-0 rounded-[5px]"
            />
            {incomeSources.length > 0 && (
              <motion.div
                key={monthKey}
                initial={entry ? { scaleX: 0 } : false}
                animate={{ scaleX: 1 }}
                transition={CHART_TRANSITION}
                className="relative z-10 flex h-full w-full origin-left items-center gap-[3px] bg-surface"
              >
                {incomeSources.map((src) => {
                  const isHovered = hoveredIncomeId === src.id;
                  const isDimmed = hoveredIncomeId !== null && !isHovered;
                  return (
                    <div
                      key={src.id}
                      onMouseEnter={() => setHoveredIncomeId(src.id)}
                      style={{
                        flex: `${Math.max(src.amount, 1)} 1 0%`,
                        backgroundColor: src.color,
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

      {/* 2. Dépenses nettes */}
      <article
        className="group flex flex-col justify-between gap-5 rounded-[18px] border border-line bg-surface p-5 sm:p-6 sm:min-h-[218px] xl:min-h-[222px]"
        onMouseLeave={() => setHoveredWeekIdx(null)}
      >
        <div className="flex h-7 items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <CreditCard className="h-[17px] w-[17px] shrink-0 text-subtle stroke-[1.75]" />
            <h2 className="truncate text-[15px] font-normal text-muted-foreground">
              Dépenses nettes
            </h2>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-[5px] bg-control px-2.5 py-1 text-[13px] font-medium text-foreground tabular-nums">
            <TrendTriangle
              direction={meta.depensesDelta.startsWith("-") ? "down" : "up"}
              className={
                meta.depensesDelta.startsWith("-")
                  ? "h-2 w-2 text-positive"
                  : "h-2 w-2 text-negative"
              }
            />
            {meta.depensesDelta.replace(/^[+-]/, "")}
          </span>
        </div>

        <div className="space-y-1">
          <p className="font-serif text-[36px] xl:text-[40px] font-semibold leading-[1.1] tracking-tight text-foreground tabular-nums">
            <AnimatedEuro value={totalDepenses} />
          </p>
          <div className="relative h-5 overflow-hidden">
            <AnimatePresence mode="popLayout" initial={false}>
              {hoveredWeek ? (
                <motion.div
                  key={hoveredWeek.label}
                  initial={{ opacity: 0, y: 5, filter: "blur(6px)" }}
                  animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                  exit={{ opacity: 0, y: -5, filter: "blur(6px)" }}
                  transition={BLUR_SWAP_TRANSITION}
                  className="flex h-5 items-center gap-1.5 text-[14px] leading-5 whitespace-nowrap"
                >
                  <span className="font-medium text-foreground tabular-nums">
                    {formatEuro(hoveredWeek.amount)}
                  </span>
                  <span className="truncate text-muted-foreground tabular-nums">
                    {hoveredWeek.rangeLabel}
                  </span>
                </motion.div>
              ) : (
                <motion.div
                  key="default-weekly"
                  initial={{ opacity: 0, y: 5, filter: "blur(6px)" }}
                  animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                  exit={{ opacity: 0, y: -5, filter: "blur(6px)" }}
                  transition={BLUR_SWAP_TRANSITION}
                  className="flex h-5 items-center gap-1.5 text-[14px] leading-5 whitespace-nowrap"
                >
                  <span className="truncate text-muted-foreground">
                    Rythme par semaine (S1–S4)
                  </span>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* 4-week hatched column cadence micro-chart */}
        <div className="relative flex h-9 w-full items-end gap-2 pt-0.5">
          {!hasWeeklyData ? (
            <div className="bg-diagonal-hatch h-full w-full rounded-[5px]" />
          ) : (
            <>
              {maxWeekVal > 0 && (
                <div
                  aria-hidden="true"
                  style={{ bottom: `${Math.min(82, Math.max(18, avgWeekPct))}%` }}
                  className="pointer-events-none absolute inset-x-0 z-10 h-[2px] translate-y-1/2 bg-[radial-gradient(circle,rgba(255,255,255,0.2)_1px,transparent_1px)] bg-[length:5px_2px] bg-repeat-x"
                />
              )}
              {meta.weeklyExpenses.map((week, idx) => {
                const fillPct =
                  week.amount > 0
                    ? Math.max(18, Math.round((week.amount / maxWeekAmount) * 100))
                    : 0;
                const isHovered = hoveredWeekIdx === idx;
                const isPeak = idx === peakWeekIdx && hoveredWeekIdx === null;
                return (
                  <div
                    key={week.label}
                    onMouseEnter={() => setHoveredWeekIdx(idx)}
                    onPointerDown={() => setHoveredWeekIdx(idx)}
                    className="relative flex h-full flex-1 cursor-pointer items-end overflow-hidden rounded-[5px]"
                  >
                    <div
                      aria-hidden="true"
                      className="bg-diagonal-hatch pointer-events-none absolute inset-0 rounded-[5px]"
                    />
                    {fillPct > 0 && (
                      <motion.div
                        key={`${monthKey}-${week.label}`}
                        initial={entry ? { height: "0%" } : false}
                        animate={{ height: `${fillPct}%` }}
                        transition={CHART_TRANSITION}
                        className={`relative z-10 w-full rounded-[5px] transition-colors duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                          isHovered || isPeak
                            ? "bg-negative"
                            : "bg-active group-hover:bg-active-hover"
                        }`}
                      />
                    )}
                  </div>
                );
              })}
            </>
          )}
        </div>
      </article>

      {/* 3. Dépenses / jour */}
      <article
        className="group flex flex-col justify-between gap-5 rounded-[18px] border border-line bg-surface p-5 sm:p-6 sm:min-h-[218px] xl:min-h-[222px]"
        onMouseLeave={() => setHoveredDayIdx(null)}
      >
        <div className="flex h-7 items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Activity className="h-[17px] w-[17px] shrink-0 text-subtle stroke-[1.75]" />
            <h2 className="truncate text-[15px] font-normal text-muted-foreground">
              Dépenses / jour
            </h2>
          </div>
          <span className="inline-flex shrink-0 items-center rounded-[5px] bg-control px-2.5 py-1 text-[13px] font-medium text-muted-foreground tabular-nums">
            {meta.isCurrentMonth
              ? `${meta.elapsedDays} / ${meta.daysInMonth} j`
              : `${meta.daysInMonth} j`}
          </span>
        </div>

        <div className="space-y-1">
          <p className="font-serif text-[36px] xl:text-[40px] font-semibold leading-[1.1] tracking-tight text-foreground tabular-nums">
            <AnimatedEuro value={dailyAverage} />
          </p>
          <div className="relative h-5 overflow-hidden">
            <AnimatePresence mode="popLayout" initial={false}>
              {hoveredDayItem !== null && hoveredDayIdx !== null ? (
                <motion.div
                  key={`day-${hoveredDayIdx}`}
                  initial={{ opacity: 0, y: 5, filter: "blur(6px)" }}
                  animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                  exit={{ opacity: 0, y: -5, filter: "blur(6px)" }}
                  transition={BLUR_SWAP_TRANSITION}
                  className="flex h-5 items-center gap-1.5 text-[14px] leading-5 whitespace-nowrap"
                >
                  <span className="font-medium text-foreground tabular-nums">
                    {formatEuro(hoveredDayItem.amount)}
                  </span>
                  <span className="text-muted-foreground tabular-nums">
                    le {formatDayShort(hoveredDayItem.dateIso)}
                  </span>
                </motion.div>
              ) : (
                <motion.div
                  key="default-daily"
                  initial={{ opacity: 0, y: 5, filter: "blur(6px)" }}
                  animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                  exit={{ opacity: 0, y: -5, filter: "blur(6px)" }}
                  transition={BLUR_SWAP_TRANSITION}
                  className="flex h-5 items-center gap-1.5 text-[14px] leading-5 whitespace-nowrap"
                >
                  <span
                    className={`inline-flex items-center gap-1 font-medium tabular-nums ${
                      meta.dailyDelta.startsWith("-")
                        ? "text-positive"
                        : "text-negative"
                    }`}
                  >
                    <TrendTriangle
                      direction={meta.dailyDelta.startsWith("-") ? "down" : "up"}
                    />
                    <span>{meta.dailyDelta.replace(/^[+-]/, "")}</span>
                  </span>
                  <span className="truncate text-muted-foreground">
                    en moyenne par jour
                  </span>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Daily pulse bars with round-dotted mean reference line */}
        <div className="relative flex h-9 w-full items-end pt-1">
          {!hasDailyData ? (
            <div className="flex h-full w-full items-center">
              <div className="h-[2px] w-full bg-[radial-gradient(circle,rgba(255,255,255,0.14)_1px,transparent_1px)] bg-[length:6px_2px] bg-repeat-x" />
            </div>
          ) : (
            <>
              <div
                aria-hidden="true"
                style={{ bottom: `${avgDailyLinePct}%` }}
                className="pointer-events-none absolute inset-x-0 z-10 h-[2px] translate-y-1/2 bg-[radial-gradient(circle,rgba(130,130,140,0.65)_1px,transparent_1px)] bg-[length:5px_2px] bg-repeat-x"
              />
              <motion.div
                key={monthKey}
                initial={entry ? { scaleY: 0 } : false}
                animate={{ scaleY: 1 }}
                transition={CHART_TRANSITION}
                className="flex h-full w-full origin-bottom items-end justify-between gap-[2.5px]"
              >
                {meta.dailySpendSeries.map((dayItem, idx) => {
                  const softRatio =
                    dayItem.amount > 0 ? Math.pow(dayItem.amount / maxDaily, 0.45) : 0;
                  const barHeight =
                    dayItem.amount > 0 ? Math.max(6, Math.round(6 + softRatio * 26)) : 4;
                  const aboveAvg = dayItem.amount > 0 && dayItem.amount >= avgDailySeries;
                  const isHovered = hoveredDayIdx === idx;
                  // Comme sur les courbes : les jours après le curseur passent au second plan.
                  const isAfter = hoveredDayIdx !== null && idx > hoveredDayIdx;
                  return (
                    <div
                      key={dayItem.dateIso}
                      onMouseEnter={() => setHoveredDayIdx(idx)}
                      onPointerDown={() => setHoveredDayIdx(idx)}
                      className="flex h-full flex-1 cursor-pointer items-end justify-center"
                    >
                      <span
                        style={{
                          height: `${barHeight}px`,
                          transitionDelay: `${idx * 8}ms`,
                        }}
                        className={`w-full origin-bottom rounded-[2px] transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-y-[1.12] ${
                          isHovered
                            ? "bg-[#6b8aff]"
                            : isAfter
                              ? "bg-control-hover"
                              : aboveAvg
                              ? "bg-[#3567ff]"
                              : "bg-active group-hover:bg-active-hover"
                        }`}
                      />
                    </div>
                  );
                })}
              </motion.div>
            </>
          )}
        </div>
      </article>

      {/* 4. Cashflow net */}
      <article
        className="group flex flex-col justify-between gap-5 rounded-[18px] border border-line bg-surface p-5 sm:p-6 sm:min-h-[218px] xl:min-h-[222px]"
        onMouseLeave={() => setHoveredCashflowIdx(null)}
      >
        <div className="flex h-7 items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <TrendingUp
              className="h-[17px] w-[17px] shrink-0 text-subtle stroke-[1.75]"
            />
            <h2 className="truncate text-[15px] font-normal text-muted-foreground">
              Cashflow net
            </h2>
          </div>
          <span className="inline-flex shrink-0 items-center rounded-[5px] bg-control px-2.5 py-1 text-[13px] font-medium text-foreground tabular-nums">
            {formatPercent(savingsRate, 1)}
          </span>
        </div>

        <div className="space-y-1">
          <p className="flex items-baseline gap-2 font-serif text-[36px] xl:text-[40px] font-semibold leading-[1.1] tracking-tight text-foreground tabular-nums">
            <TrendTriangle
              direction={netCashflow >= 0 ? "up" : "down"}
              className={`h-3 w-3 self-center ${
                netCashflow >= 0 ? "text-positive" : "text-negative"
              }`}
            />
            <AnimatedEuro value={netCashflow} />
          </p>
          <div className="relative h-5 overflow-hidden">
            <AnimatePresence mode="popLayout" initial={false}>
              {activeCfPoint ? (
                <motion.div
                  key={activeCfPoint.label}
                  initial={{ opacity: 0, y: 5, filter: "blur(6px)" }}
                  animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                  exit={{ opacity: 0, y: -5, filter: "blur(6px)" }}
                  transition={BLUR_SWAP_TRANSITION}
                  className="flex h-5 items-center gap-1.5 text-[14px] leading-5 whitespace-nowrap"
                >
                  <span className="inline-flex items-center gap-1 font-medium text-foreground tabular-nums">
                    <TrendTriangle
                      direction={activeCfPoint.net >= 0 ? "up" : "down"}
                      className={
                        activeCfPoint.net >= 0
                          ? "text-positive"
                          : "text-negative"
                      }
                    />
                    <span>{formatEuro(activeCfPoint.net)}</span>
                  </span>
                  <span className="text-muted-foreground">{activeCfPoint.label}</span>
                </motion.div>
              ) : (
                <motion.div
                  key="default-cashflow"
                  initial={{ opacity: 0, y: 5, filter: "blur(6px)" }}
                  animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                  exit={{ opacity: 0, y: -5, filter: "blur(6px)" }}
                  transition={BLUR_SWAP_TRANSITION}
                  className="flex h-5 items-center gap-1.5 text-[14px] leading-5 whitespace-nowrap"
                >
                  <span
                    className={`inline-flex items-center gap-1 font-medium tabular-nums ${
                      meta.cashflowDelta.startsWith("-")
                        ? "text-negative"
                        : "text-positive"
                    }`}
                  >
                    <TrendTriangle
                      direction={
                        meta.cashflowDelta.startsWith("-") ? "down" : "up"
                      }
                    />
                    <span>{meta.cashflowDelta.replace(/^[+-]/, "")}</span>
                  </span>
                  <span className="truncate text-muted-foreground">
                    vs mois précédent
                  </span>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* 6-month smooth cashflow sparkline with round-dotted average reference */}
        <div className="relative flex h-9 w-full items-center">
          {!hasCashflowSeries ? (
            <div className="h-[2px] w-full bg-[radial-gradient(circle,rgba(255,255,255,0.14)_1px,transparent_1px)] bg-[length:6px_2px] bg-repeat-x" />
          ) : (
            <>
              <div
                aria-hidden="true"
                style={{ top: `${avgCfYPct}%` }}
                className="pointer-events-none absolute inset-x-0 -translate-y-1/2 h-[2px] bg-[radial-gradient(circle,rgba(255,255,255,0.18)_1px,transparent_1px)] bg-[length:5px_2px] bg-repeat-x"
              />
              <motion.div
                key={monthKey}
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
                    <linearGradient
                      id={cashflowGradId}
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop
                        offset="0%"
                        stopColor={cashflowAccent}
                        stopOpacity="0.22"
                      />
                      <stop offset="100%" stopColor={cashflowAccent} stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  {cfPoints.length > 1 && (
                    <SplitPath
                      d={`${cfPath} L ${lastCfPoint.x.toFixed(2)} ${sparkHeight} L ${cfPoints[0].x.toFixed(2)} ${sparkHeight} Z`}
                      cursorX={activeCfPoint ? activeCfPoint.x : null}
                      width={100}
                      height={sparkHeight}
                      fill={`url(#${cashflowGradId})`}
                      dimColor="transparent"
                    />
                  )}
                  <SplitPath
                    d={cfPath}
                    cursorX={activeCfPoint ? activeCfPoint.x : null}
                    width={100}
                    height={sparkHeight}
                    stroke={cashflowAccent}
                    strokeWidth={2}
                    nonScalingStroke
                  />
                </svg>

                {displayCfPoint && (
                  <span
                    aria-hidden="true"
                    style={{
                      left: `${displayCfPoint.x}%`,
                      top: `${displayCfYPct}%`,
                      backgroundColor: `${cashflowAccent}40`,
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
                  gridTemplateColumns: `repeat(${Math.max(cfPoints.length, 1)}, minmax(0, 1fr))`,
                }}
              >
                {cfPoints.map((pt, idx) => (
                  <div
                    key={pt.label}
                    onMouseEnter={() => setHoveredCashflowIdx(idx)}
                    onPointerDown={() => setHoveredCashflowIdx(idx)}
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
