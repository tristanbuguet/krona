"use client";

import { KPI_ROW_CLASS } from "@/lib/responsive";
import { useEntryAnimation } from "@/components/ui/useEntryAnimation";
import { useId, useMemo, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  Wallet,
  Banknote,
  CreditCard,
  CalendarClock,
  ArrowUpRight,
} from "lucide-react";
import { formatEuro } from "@/lib/format";
import { AnimatedEuro } from "@/components/ui/AnimatedEuro";
import { buildSmoothPath } from "@/lib/svgCharts";
import type { HomeComputedData } from "@/lib/financeTypes";
import { BLUR_SWAP_TRANSITION, CHART_EASE, CHART_SWEEP_CLIP, CHART_TRANSITION } from "@/lib/chartMotion";
import { useSettings } from "@/components/SettingsProvider";
import { buildOperationsHref } from "@/lib/operationsLink";
import { computeSpendingPace, resolveSpendingCeiling } from "@/lib/spendingPace";
import { TrendTriangle } from "@/components/ui/TrendTriangle";
import { buildLiquidityDots, LIQUIDITY_TIER_META, type LiquidityTier } from "@/lib/liquidity";
import { LiquidityDetailModal } from "./LiquidityDetailModal";
import { MonthBudgetModal } from "./MonthBudgetModal";

const LIQUIDITY_DOT_COLUMNS = 24;
const LIQUIDITY_DOT_ROWS = 4;

interface KpiCardsRowProps {
  data: HomeComputedData;
}

export function KpiCardsRow({ data }: KpiCardsRowProps) {
  const entry = useEntryAnimation();
  const { settings } = useSettings();
  const sparkGradId = useId();
  const [isDepenseHovered, setIsDepenseHovered] = useState(false);
  const { patrimoineNet, resteAVivre, depense, finDeMois } = data;

  // Plafond (paramètres) et rythme normal : part du mois écoulée.
  const isCurrentMonth = data.abonnements.currentDay !== null;
  const elapsedDays = data.abonnements.currentDay ?? data.abonnements.daysInMonth;
  const ceiling = resolveSpendingCeiling(settings, data.cashflowHeadline.revenus);
  const pace = computeSpendingPace(
    depense.value,
    ceiling,
    elapsedDays,
    data.abonnements.daysInMonth
  );

  // Fin de mois : trajectoire du solde (réelle puis projetée) sur les jours du mois.
  const series = [...finDeMois.actualSeries, ...finDeMois.projectedSeries.slice(1)];
  const hasSparkline = finDeMois.hasBalance && series.length > 1;
  const sparkHeight = 36;
  const sparkPadY = 6;
  const minBal = hasSparkline ? Math.min(...series) : 0;
  const maxBal = hasSparkline ? Math.max(...series) : 1;
  const totalPoints = Math.max(series.length - 1, 1);
  const toPoint = (val: number, idx: number) => ({
    x: (idx / totalPoints) * 98.5,
    y:
      sparkHeight -
      sparkPadY -
      ((val - minBal) / Math.max(maxBal - minBal, 1)) * (sparkHeight - sparkPadY * 2),
  });
  const actualPoints = finDeMois.actualSeries.map((v, i) => toPoint(v, i));
  const projectedPoints = finDeMois.projectedSeries.map((v, i) =>
    toPoint(v, finDeMois.actualSeries.length - 1 + i)
  );
  const actualPath = buildSmoothPath(actualPoints);
  const projectedPath = projectedPoints.length > 1 ? buildSmoothPath(projectedPoints) : "";
  const todayPoint = actualPoints[actualPoints.length - 1];
  const endPoint = projectedPoints[projectedPoints.length - 1] ?? todayPoint;
  const zeroYPct =
    hasSparkline && minBal < 0 && maxBal > 0
      ? ((sparkHeight - sparkPadY - ((0 - minBal) / Math.max(maxBal - minBal, 1)) * (sparkHeight - sparkPadY * 2)) / sparkHeight) * 100
      : null;
  const finDeMoisNegative = finDeMois.value < 0;
  const monthName = data.monthLabel.split(" ")[0]?.toLowerCase() ?? "";
  const [isFinHovered, setIsFinHovered] = useState(false);
  const [monthBudgetOpen, setMonthBudgetOpen] = useState(false);

  // Patrimoine net : répartition disponible / mobilisable / bloqué.
  const [liquidityOpen, setLiquidityOpen] = useState(false);
  const [hoveredTier, setHoveredTier] = useState<LiquidityTier | null>(null);
  const { liquidity } = patrimoineNet;
  const hasLiquidity = liquidity.tiers.some((t) => t.amount > 0);
  const liquidityDots = useMemo(
    () => buildLiquidityDots(liquidity.tiers, LIQUIDITY_DOT_COLUMNS, LIQUIDITY_DOT_ROWS),
    [liquidity.tiers]
  );
  const subtitleTier = hasLiquidity
    ? liquidity.tiers.find((t) => t.tier === (hoveredTier ?? "disponible")) ?? null
    : null;

  return (
    <>
      <section
        aria-label="Indicateurs financiers clés"
        className={`${KPI_ROW_CLASS} xl:grid-cols-4`}
      >
        {/* 1. Patrimoine net : total, puis part disponible / mobilisable / bloquée en points */}
        <article className="group flex flex-col justify-between gap-5 rounded-[18px] border border-line bg-surface p-5 sm:p-6 sm:min-h-[218px] xl:min-h-[222px]">
          <div className="flex h-7 items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Wallet className="h-[17px] w-[17px] shrink-0 text-subtle stroke-[1.75]" />
              <h2 className="truncate text-[15px] font-normal text-muted-foreground">
                Patrimoine net
              </h2>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {patrimoineNet.delta ? (
                <span className="inline-flex items-center gap-1.5 rounded-[5px] bg-control px-2.5 py-1 text-[13px] font-medium text-foreground tabular-nums">
                  <TrendTriangle
                    direction={patrimoineNet.delta.startsWith("-") ? "down" : "up"}
                    className={
                      patrimoineNet.delta.startsWith("-")
                        ? "h-2 w-2 text-negative"
                        : "h-2 w-2 text-positive"
                    }
                  />
                  {patrimoineNet.delta.replace(/^[+-]/, "")}
                </span>
              ) : null}
              {hasLiquidity && (
                <button
                  type="button"
                  onClick={() => setLiquidityOpen(true)}
                  aria-label="Voir le patrimoine disponible et bloqué"
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-control text-muted-foreground transition-colors duration-200 hover:bg-control-hover hover:text-foreground active:scale-95 cursor-pointer"
                >
                  <ArrowUpRight className="h-3.5 w-3.5 stroke-[1.75]" />
                </button>
              )}
            </div>
          </div>

          <div className="space-y-1">
            <p className="font-serif text-[36px] xl:text-[40px] font-semibold leading-[1.1] tracking-tight text-foreground tabular-nums">
              <AnimatedEuro value={patrimoineNet.value} />
            </p>
            {/* Sous-titre : bascule en fondu flou quand un palier est survolé, comme les autres cartes. */}
            <div className="relative h-5 overflow-hidden">
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.p
                  key={subtitleTier ? hoveredTier ?? "default" : "subtitle"}
                  initial={{ opacity: 0, y: 5, filter: "blur(6px)" }}
                  animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                  exit={{ opacity: 0, y: -5, filter: "blur(6px)" }}
                  transition={BLUR_SWAP_TRANSITION}
                  className="flex h-5 items-center gap-2 text-[14px] leading-5 text-muted-foreground"
                >
                  {subtitleTier ? (
                    <>
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 shrink-0 rounded-full"
                        style={{ backgroundColor: LIQUIDITY_TIER_META[subtitleTier.tier].color }}
                      />
                      <span className="truncate tabular-nums">
                        {hoveredTier
                          ? `${subtitleTier.label} · ${formatEuro(subtitleTier.amount)} · ${subtitleTier.sharePct} %`
                          : `${formatEuro(subtitleTier.amount)} disponibles`}
                      </span>
                    </>
                  ) : (
                    <span className="truncate">{patrimoineNet.subtitle}</span>
                  )}
                </motion.p>
              </AnimatePresence>
            </div>
          </div>

          {/* Points : chaque point porte une part du patrimoine, de gauche à droite disponible,
              mobilisable puis bloqué. Survol : le palier s'allume et s'affiche au-dessus. */}
          <div className="h-9 w-full pt-1">
            {!hasLiquidity ? (
              <div className="flex h-full items-center">
                <div className="h-[2px] w-full bg-[radial-gradient(circle,rgba(255,255,255,0.14)_1px,transparent_1px)] bg-[length:6px_2px] bg-repeat-x" />
              </div>
            ) : (
              <motion.button
                type="button"
                key={data.key}
                {...CHART_SWEEP_CLIP}
                initial={entry ? CHART_SWEEP_CLIP.initial : false}
                onClick={() => setLiquidityOpen(true)}
                onMouseLeave={() => setHoveredTier(null)}
                onBlur={() => setHoveredTier(null)}
                aria-label={`Répartition : ${liquidity.tiers
                  .map((t) => `${t.label} ${t.sharePct} %`)
                  .join(", ")}`}
                className="flex h-full w-full items-end justify-between gap-[3px] cursor-pointer focus-visible:outline-none"
              >
                {liquidityDots.map((column, colIdx) => {
                  const columnTier = column.find((t) => t !== null) ?? null;
                  return (
                    <span
                      key={colIdx}
                      onMouseEnter={() => setHoveredTier(columnTier)}
                      className="flex h-full flex-col-reverse items-center justify-start gap-[4px]"
                    >
                      {column.map((tier, dotIdx) => {
                        const isActive = hoveredTier === null || hoveredTier === tier;
                        return (
                          <span
                            key={dotIdx}
                            style={{
                              transitionDelay: `${colIdx * 10 + dotIdx * 12}ms`,
                              backgroundColor: tier ? LIQUIDITY_TIER_META[tier].color : undefined,
                            }}
                            className={`h-[5px] w-[5px] rounded-full transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                              tier === null
                                ? "bg-active"
                                : isActive
                                  ? hoveredTier === tier
                                    ? "scale-125 opacity-100"
                                    : "opacity-75 group-hover:opacity-95"
                                  : "opacity-20"
                            }`}
                          />
                        );
                      })}
                    </span>
                  );
                })}
              </motion.button>
            )}
          </div>
        </article>

        {/* 2. Reste à vivre */}
        <article className="group flex flex-col justify-between gap-5 rounded-[18px] border border-line bg-surface p-5 sm:p-6 sm:min-h-[218px] xl:min-h-[222px]">
          <div className="flex h-7 items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Banknote className="h-[17px] w-[17px] shrink-0 text-subtle stroke-[1.75]" />
              <h2 className="truncate text-[15px] font-normal text-muted-foreground">
                Reste à vivre
              </h2>
            </div>
            <Link
              href="/operations"
              aria-label="Voir le détail du reste à vivre"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-control text-muted-foreground transition-colors duration-200 hover:bg-control-hover hover:text-foreground"
            >
              <ArrowUpRight className="h-3.5 w-3.5 stroke-[1.75]" />
            </Link>
          </div>

          <div className="space-y-1">
            <p className="font-serif text-[36px] xl:text-[40px] font-semibold leading-[1.1] tracking-tight text-foreground tabular-nums">
              <AnimatedEuro value={resteAVivre.value} />
            </p>
            <div className="flex h-5 items-center gap-2 text-[14px] leading-5">
              {resteAVivre.delta ? (
                <span
                  className={`inline-flex shrink-0 items-center gap-1 font-medium tabular-nums ${
                    resteAVivre.delta.startsWith("-") ? "text-negative" : "text-positive"
                  }`}
                >
                  <TrendTriangle
                    direction={resteAVivre.delta.startsWith("-") ? "down" : "up"}
                  />
                  <span>{resteAVivre.delta.replace(/^[+-]/, "")}</span>
                </span>
              ) : null}
              <span className="truncate text-muted-foreground">{resteAVivre.deltaContext}</span>
            </div>
          </div>

          {/* Vertical bar histogram with subtle staggered stretch on card hover */}
          <div className="h-9 w-full pt-1">
            {resteAVivre.histogram.length === 0 ? (
              <div className="flex h-full items-center">
                <div className="h-[2px] w-full bg-[radial-gradient(circle,rgba(255,255,255,0.14)_1px,transparent_1px)] bg-[length:6px_2px] bg-repeat-x" />
              </div>
            ) : (
              <motion.div
                key={data.key}
                initial={entry ? { scaleY: 0 } : false}
                animate={{ scaleY: 1 }}
                transition={CHART_TRANSITION}
                aria-hidden="true"
                className="flex h-full w-full origin-bottom items-end justify-between gap-[3px]"
              >
                {resteAVivre.histogram.map((barHeight, idx) => {
                  const isHighlighted =
                    idx >= resteAVivre.highlightStart && idx <= resteAVivre.highlightEnd;
                  const scaledHeight = Math.max(6, Math.round((barHeight / 44) * 32));
                  return (
                    <span
                      key={idx}
                      style={{
                        height: `${scaledHeight}px`,
                        transitionDelay: `${idx * 6}ms`,
                      }}
                      className={`w-[2.5px] origin-bottom rounded-[2px] transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-y-[1.12] ${
                        isHighlighted
                          ? "bg-brand-blue group-hover:brightness-115"
                          : "bg-active group-hover:bg-active-hover"
                      }`}
                    />
                  );
                })}
              </motion.div>
            )}
          </div>
        </article>

        {/* 3. Dépense : suivi du plafond et du rythme normal */}
        <article
          onMouseEnter={() => setIsDepenseHovered(true)}
          onMouseLeave={() => setIsDepenseHovered(false)}
          className="group flex flex-col justify-between gap-5 rounded-[18px] border border-line bg-surface p-5 sm:p-6 sm:min-h-[218px] xl:min-h-[222px]"
        >
          <div className="flex h-7 items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <CreditCard className="h-[17px] w-[17px] shrink-0 text-subtle stroke-[1.75]" />
              <h2 className="truncate text-[15px] font-normal text-muted-foreground">
                Dépenses
              </h2>
            </div>
            <Link
              href={buildOperationsHref({ filter: "expenses" })}
              aria-label="Consulter les dépenses"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-control text-muted-foreground transition-colors duration-200 hover:bg-control-hover hover:text-foreground"
            >
              <ArrowUpRight className="h-3.5 w-3.5 stroke-[1.75]" />
            </Link>
          </div>

          <div className="space-y-1">
            <p className="font-serif text-[36px] xl:text-[40px] font-semibold leading-[1.1] tracking-tight text-foreground tabular-nums">
              <AnimatedEuro value={depense.value} />
            </p>
            <div className="relative h-5 overflow-hidden">
              <AnimatePresence mode="popLayout" initial={false}>
                {pace && isDepenseHovered && isCurrentMonth ? (
                  <motion.p
                    key="pace-hover"
                    initial={{ opacity: 0, y: 5, filter: "blur(6px)" }}
                    animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                    exit={{ opacity: 0, y: -5, filter: "blur(6px)" }}
                    transition={BLUR_SWAP_TRANSITION}
                    className="h-5 truncate text-[14px] leading-5 text-muted-foreground tabular-nums"
                  >
                    Rythme normal au {elapsedDays} :{" "}
                    <span className="font-medium text-foreground">
                      {formatEuro(pace.expectedAmount)}
                    </span>
                  </motion.p>
                ) : (
                  <motion.p
                    key="pace-default"
                    initial={{ opacity: 0, y: 5, filter: "blur(6px)" }}
                    animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                    exit={{ opacity: 0, y: -5, filter: "blur(6px)" }}
                    transition={BLUR_SWAP_TRANSITION}
                    className="h-5 truncate text-[14px] leading-5 text-muted-foreground tabular-nums"
                  >
                    {pace ? (
                      pace.state === "over" ? (
                        <>
                          <span className="font-medium text-negative">
                            Plafond dépassé de {formatEuro(depense.value - pace.ceiling)}
                          </span>
                        </>
                      ) : (
                        <>
                          <span
                            className={`font-medium ${
                              pace.state === "ahead" ? "text-negative" : "text-foreground"
                            }`}
                          >
                            {Math.round(pace.usedPct)} %
                          </span>{" "}
                          du plafond de {formatEuro(pace.ceiling)}
                        </>
                      )
                    ) : (
                      depense.subtitle
                    )}
                  </motion.p>
                )}
              </AnimatePresence>
            </div>
          </div>

          {/* Jauge : dépensé / plafond, avec le repère du rythme normal (jour du mois) */}
          <div className="relative flex h-9 items-center">
            {pace ? (
              <>
                <div
                  role="meter"
                  aria-valuenow={Math.round(pace.usedPct)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={`Dépenses : ${Math.round(pace.usedPct)} % du plafond${
                    isCurrentMonth ? `, rythme normal ${Math.round(pace.expectedPct)} %` : ""
                  }`}
                  className="relative h-[16px] w-full origin-center overflow-hidden rounded-[5px] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-y-[1.18]"
                >
                  <div
                    aria-hidden="true"
                    className="bg-diagonal-hatch pointer-events-none absolute inset-0 rounded-[5px]"
                  />
                  <motion.div
                    key={data.key}
                    initial={entry ? { width: "0%" } : false}
                    animate={{ width: `${Math.min(100, Math.max(pace.usedPct > 0 ? 3 : 0, pace.usedPct))}%` }}
                    transition={CHART_TRANSITION}
                    className={`relative z-10 h-full overflow-hidden rounded-[5px] transition-[background-color,filter] duration-300 group-hover:brightness-115 ${
                      pace.state === "under" ? "bg-[#14a44c]" : "bg-negative"
                    }`}
                  >
                    {/* Reflet qui traverse la jauge au survol de la carte */}
                    <AnimatePresence>
                      {isDepenseHovered && (
                        <motion.span
                          aria-hidden="true"
                          initial={{ x: "-120%" }}
                          animate={{ x: "320%" }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.9, ease: CHART_EASE }}
                          className="pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/30 to-transparent"
                        />
                      )}
                    </AnimatePresence>
                  </motion.div>
                </div>

                {isCurrentMonth && (
                  <div
                    aria-hidden="true"
                    style={{ left: `${Math.min(99, Math.max(1, pace.expectedPct))}%` }}
                    className="pointer-events-none absolute top-1/2 z-20 h-[24px] w-[2px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground shadow-[0_0_0_2px_#121214] transition-[left,height] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:h-[28px]"
                  />
                )}
              </>
            ) : (
              <p className="text-[12px] text-subtle">
                Plafond non défini : à régler dans les paramètres.
              </p>
            )}
          </div>
        </article>

        {/* 4. Fin de mois : solde projeté au dernier jour */}
        <article
          onMouseEnter={() => setIsFinHovered(true)}
          onMouseLeave={() => setIsFinHovered(false)}
          className="group flex flex-col justify-between gap-5 rounded-[18px] border border-line bg-surface p-5 sm:p-6 sm:min-h-[218px] xl:min-h-[222px]"
        >
          <div className="flex h-7 items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <CalendarClock className="h-[17px] w-[17px] shrink-0 text-subtle stroke-[1.75]" />
              <h2 className="truncate text-[15px] font-normal text-muted-foreground">
                Fin de mois
              </h2>
            </div>
            {finDeMois.hasBalance ? (
              <button
                type="button"
                onClick={() => setMonthBudgetOpen(true)}
                aria-label="Voir le détail du mois"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-control text-muted-foreground transition-colors duration-200 hover:bg-control-hover hover:text-foreground active:scale-95 cursor-pointer"
              >
                <ArrowUpRight className="h-3.5 w-3.5 stroke-[1.75]" />
              </button>
            ) : (
              <Link
                href="/operations"
                aria-label="Voir les opérations du mois"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-control text-muted-foreground transition-colors duration-200 hover:bg-control-hover hover:text-foreground"
              >
                <ArrowUpRight className="h-3.5 w-3.5 stroke-[1.75]" />
              </Link>
            )}
          </div>

          <div className="space-y-1">
            <p
              className={`font-serif text-[36px] xl:text-[40px] font-semibold leading-[1.1] tracking-tight tabular-nums ${
                finDeMois.hasBalance && finDeMoisNegative ? "text-negative" : "text-foreground"
              }`}
            >
              {finDeMois.hasBalance ? (
                <>
                  {finDeMois.isCurrentMonth && <span className="text-muted-foreground">≈ </span>}
                  <AnimatedEuro value={finDeMois.value} />
                </>
              ) : (
                "—"
              )}
            </p>
            <div className="relative h-5 overflow-hidden">
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.p
                  key={isFinHovered && finDeMois.isCurrentMonth ? "detail" : "default"}
                  initial={{ opacity: 0, y: 5, filter: "blur(6px)" }}
                  animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                  exit={{ opacity: 0, y: -5, filter: "blur(6px)" }}
                  transition={BLUR_SWAP_TRANSITION}
                  className="h-5 truncate text-[14px] leading-5 text-muted-foreground tabular-nums"
                >
                  {!finDeMois.hasBalance
                    ? "Connecte ta banque pour l'estimer"
                    : finDeMois.isCurrentMonth
                      ? isFinHovered
                        ? `${formatEuro(finDeMois.balanceNow)} auj.${
                            finDeMois.expectedIncome > 0 ? ` + ${formatEuro(finDeMois.expectedIncome)}` : ""
                          } − ${formatEuro(finDeMois.remainingFixedCharges + finDeMois.projectedVariable)} à venir`
                        : `sur le compte au ${data.abonnements.daysInMonth} ${monthName}`
                      : `solde au ${data.abonnements.daysInMonth} ${monthName}`}
                </motion.p>
              </AnimatePresence>
            </div>
          </div>

          {/* Trajectoire du solde : réelle (trait plein) puis projetée (pointillés) */}
          <div className="relative flex h-9 w-full items-center">
            {!hasSparkline ? (
              <div className="h-[2px] w-full bg-[radial-gradient(circle,rgba(255,255,255,0.14)_1px,transparent_1px)] bg-[length:6px_2px] bg-repeat-x" />
            ) : (
              <>
                {zeroYPct !== null && (
                  <div
                    aria-hidden="true"
                    style={{ top: `${zeroYPct}%` }}
                    className="pointer-events-none absolute inset-x-0 -translate-y-1/2 h-[2px] bg-[radial-gradient(circle,rgba(255,255,255,0.18)_1px,transparent_1px)] bg-[length:5px_2px] bg-repeat-x"
                  />
                )}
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
                      <linearGradient id={sparkGradId} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#a163f0" stopOpacity="0.22" />
                        <stop offset="100%" stopColor="#a163f0" stopOpacity="0" />
                      </linearGradient>
                    </defs>
                    {actualPoints.length > 1 && (
                      <path
                        d={`${actualPath} L ${todayPoint.x.toFixed(2)} ${sparkHeight} L ${actualPoints[0].x.toFixed(2)} ${sparkHeight} Z`}
                        fill={`url(#${sparkGradId})`}
                      />
                    )}
                    <path
                      d={actualPath}
                      fill="none"
                      stroke="#a163f0"
                      strokeWidth="2"
                      strokeLinecap="round"
                      vectorEffect="non-scaling-stroke"
                    />
                    {projectedPath && (
                      <path
                        d={projectedPath}
                        fill="none"
                        stroke="#a163f0"
                        strokeOpacity={0.7}
                        strokeWidth="2"
                        strokeDasharray="3 4"
                        strokeLinecap="round"
                        vectorEffect="non-scaling-stroke"
                        className="transition-[stroke-opacity] duration-300 group-hover:[stroke-opacity:1]"
                      />
                    )}
                  </svg>
                  {/* Aujourd'hui */}
                  {todayPoint && projectedPath && (
                    <span
                      aria-hidden="true"
                      style={{ left: `${todayPoint.x}%`, top: `${(todayPoint.y / sparkHeight) * 100}%` }}
                      className="pointer-events-none absolute h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#d2b4ff]"
                    />
                  )}
                  {/* Fin de mois (projetée ou réelle) */}
                  {endPoint && (
                    <span
                      aria-hidden="true"
                      style={{ left: `${endPoint.x}%`, top: `${(endPoint.y / sparkHeight) * 100}%` }}
                      className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 flex h-3 w-3 items-center justify-center rounded-full bg-[#a163f0]/25 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-150 group-hover:bg-[#a163f0]/45"
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-[#d2b4ff]" />
                    </span>
                  )}
                </motion.div>
              </>
            )}
          </div>
        </article>
      </section>

      <LiquidityDetailModal
        open={liquidityOpen}
        onClose={() => setLiquidityOpen(false)}
        liquidity={liquidity}
        monthLabel={data.monthLabel}
      />

      <MonthBudgetModal
        open={monthBudgetOpen}
        onClose={() => setMonthBudgetOpen(false)}
        finDeMois={finDeMois}
        monthLabel={data.monthLabel}
        daysInMonth={data.abonnements.daysInMonth}
      />
    </>
  );
}
