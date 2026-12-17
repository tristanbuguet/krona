"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  Wallet,
  Banknote,
  CreditCard,
  PieChart,
  ArrowUpRight,
} from "lucide-react";
import { formatEuro, formatPercent } from "@/lib/format";
import { buildSmoothPath } from "@/lib/svgCharts";
import type { HomeComputedData } from "@/lib/financeTypes";
import { CHART_SWEEP_CLIP, CHART_TRANSITION } from "@/lib/chartMotion";
import { useSettings } from "@/components/SettingsProvider";
import { buildOperationsHref } from "@/lib/operationsLink";
import { TrendTriangle } from "@/components/ui/TrendTriangle";

interface KpiCardsRowProps {
  data: HomeComputedData;
}

export function KpiCardsRow({ data }: KpiCardsRowProps) {
  const { settings } = useSettings();
  const sparkGradId = useId();
  const [isDepenseHovered, setIsDepenseHovered] = useState(false);
  const [hoveredExpenseId, setHoveredExpenseId] = useState<string | null>(null);
  const { patrimoineNet, resteAVivre, depense, tauxEpargne } = data;

  const monthlyIncome = data.cashflowHeadline.revenus;
  const rawCeilingPercent =
    settings.spendingCeilingMode === "percent"
      ? settings.spendingCeilingPercent
      : monthlyIncome > 0
        ? (settings.spendingCeilingAmount / monthlyIncome) * 100
        : 70;
  const ceilingMarkerPercent = Math.min(98, Math.max(2, rawCeilingPercent));

  // Segments issus de toutes les catégories de dépenses du mois (somme exacte = 100 %)
  const expenseSegments = depense.segments;
  const spentPercentTotal =
    depense.value > 0 ? Math.min(96, Math.max(12, depense.ratioPercent)) : 0;
  const hoveredExpense =
    hoveredExpenseId !== null
      ? expenseSegments.find((c) => c.id === hoveredExpenseId) ?? null
      : null;

  // Compute smooth sparkline coordinates safely (handles empty or 1-point arrays)
  const hasSparkline = tauxEpargne.sparkline.length > 0;
  const minRate = hasSparkline ? Math.min(...tauxEpargne.sparkline) - 2 : 0;
  const maxRate = hasSparkline ? Math.max(...tauxEpargne.sparkline) + 2 : 100;
  const sparkHeight = 36;
  const sparkPadY = 6;
  const sparkPoints = tauxEpargne.sparkline.map((val, idx) => {
    const x = (idx / Math.max(tauxEpargne.sparkline.length - 1, 1)) * 98.5;
    const norm = (val - minRate) / Math.max(maxRate - minRate, 1);
    const y = sparkHeight - sparkPadY - norm * (sparkHeight - sparkPadY * 2);
    return { x, y };
  });
  const sparkPath = buildSmoothPath(sparkPoints);
  const avgRate = hasSparkline
    ? tauxEpargne.sparkline.reduce((sum, val) => sum + val, 0) /
      tauxEpargne.sparkline.length
    : 0;
  const avgRateNorm = (avgRate - minRate) / Math.max(maxRate - minRate, 1);
  const avgRateY =
    sparkHeight - sparkPadY - avgRateNorm * (sparkHeight - sparkPadY * 2);
  const avgRateYPct = (avgRateY / sparkHeight) * 100;
  const lastSparkPoint = sparkPoints[sparkPoints.length - 1];
  const lastSparkYPct = lastSparkPoint ? (lastSparkPoint.y / sparkHeight) * 100 : 50;

  return (
    <section
      aria-label="Indicateurs financiers clés"
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
    >
      {/* 1. Patrimoine net */}
      <article className="group flex flex-col justify-between gap-5 rounded-[18px] border border-line bg-surface p-5 sm:p-6 sm:min-h-[218px] xl:min-h-[222px]">
        <div className="flex h-7 items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Wallet className="h-[17px] w-[17px] shrink-0 text-negative stroke-[1.75]" />
            <h2 className="truncate text-[15px] font-normal text-muted-foreground">
              Patrimoine net
            </h2>
          </div>
          {patrimoineNet.delta ? (
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-[5px] bg-control px-2.5 py-1 text-[13px] font-medium text-foreground tabular-nums">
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
        </div>

        <div className="space-y-1">
          <p className="font-serif text-[36px] xl:text-[40px] font-semibold leading-[1.1] tracking-tight text-foreground tabular-nums">
            {formatEuro(patrimoineNet.value)}
          </p>
          <p className="h-5 truncate text-[14px] leading-5 text-muted-foreground">
            {patrimoineNet.subtitle}
          </p>
        </div>

        {/* Dot-matrix micro-chart with subtle wave illumination on card hover */}
        <div className="h-9 w-full pt-1">
          {patrimoineNet.dotMatrix.length === 0 ? (
            <div className="flex h-full items-center">
              <div className="h-[2px] w-full bg-[radial-gradient(circle,rgba(255,255,255,0.14)_1px,transparent_1px)] bg-[length:6px_2px] bg-repeat-x" />
            </div>
          ) : (
            <motion.div
              key={data.key}
              {...CHART_SWEEP_CLIP}
              aria-hidden="true"
              className="flex h-full w-full items-end justify-between gap-[3px]"
            >
              {patrimoineNet.dotMatrix.map((dotsCount, colIdx) => {
                const isHighlighted =
                  colIdx >= patrimoineNet.highlightStart &&
                  colIdx <= patrimoineNet.highlightEnd;
                return (
                  <div
                    key={colIdx}
                    className="flex flex-col-reverse items-center gap-[3px]"
                  >
                    {Array.from({ length: dotsCount }).map((_, dotIdx) => (
                      <span
                        key={dotIdx}
                        style={{
                          transitionDelay: `${colIdx * 7 + dotIdx * 12}ms`,
                        }}
                        className={`h-[3.5px] w-[3.5px] rounded-full transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                          isHighlighted
                            ? "bg-negative group-hover:scale-125 group-hover:brightness-125"
                            : "bg-[#303033] group-hover:bg-[#3e3e44]"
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

      {/* 2. Reste à vivre */}
      <article className="group flex flex-col justify-between gap-5 rounded-[18px] border border-line bg-surface p-5 sm:p-6 sm:min-h-[218px] xl:min-h-[222px]">
        <div className="flex h-7 items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Banknote className="h-[17px] w-[17px] shrink-0 text-brand-blue stroke-[1.75]" />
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
            {formatEuro(resteAVivre.value)}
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
              initial={{ scaleY: 0 }}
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
                    className={`w-[2.5px] origin-bottom rounded-[1px] transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-y-[1.12] ${
                      isHighlighted
                        ? "bg-brand-blue group-hover:brightness-115"
                        : "bg-[#303033] group-hover:bg-[#3f3f45]"
                    }`}
                  />
                );
              })}
            </motion.div>
          )}
        </div>
      </article>

      {/* 3. Dépense */}
      <article
        onMouseEnter={() => setIsDepenseHovered(true)}
        onMouseLeave={() => {
          setIsDepenseHovered(false);
          setHoveredExpenseId(null);
        }}
        className="group flex flex-col justify-between gap-5 rounded-[18px] border border-line bg-surface p-5 sm:p-6 sm:min-h-[218px] xl:min-h-[222px]"
      >
        <div className="flex h-7 items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <CreditCard className="h-[17px] w-[17px] shrink-0 text-[#14a44c] stroke-[1.75]" />
            <h2 className="truncate text-[15px] font-normal text-muted-foreground">
              Dépense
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
            {formatEuro(depense.value)}
          </p>
          <div className="relative h-5 overflow-hidden">
            <AnimatePresence mode="popLayout" initial={false}>
              {hoveredExpense ? (
                <motion.div
                  key={hoveredExpense.id}
                  initial={{ opacity: 0, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -5 }}
                  transition={{ duration: 0.16, ease: "easeOut" }}
                  className="flex h-5 items-center gap-1.5 text-[14px] leading-5 whitespace-nowrap"
                >
                  <span
                    aria-hidden="true"
                    style={{ backgroundColor: hoveredExpense.color }}
                    className="h-2 w-2 shrink-0 rounded-full"
                  />
                  <span className="font-medium text-foreground tabular-nums">
                    {formatEuro(hoveredExpense.spent)}
                  </span>
                  <span className="truncate text-muted-foreground tabular-nums">
                    {hoveredExpense.label} · {hoveredExpense.sharePct} %
                  </span>
                </motion.div>
              ) : (
                <motion.div
                  key="default"
                  initial={{ opacity: 0, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -5 }}
                  transition={{ duration: 0.16, ease: "easeOut" }}
                  className="flex h-5 items-center gap-1.5 text-[14px] leading-5 whitespace-nowrap"
                >
                  {depense.value > 0 || depense.ratioPercent > 0 ? (
                    <span className="font-medium text-foreground tabular-nums">
                      {depense.ratioPercent} %
                    </span>
                  ) : null}
                  <span className="truncate text-muted-foreground">{depense.subtitle}</span>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Segmented category breakdown bar over a stationary diagonal-hatched track */}
        <div className="relative flex h-9 items-center">
          <div
            role="group"
            aria-label="Répartition des dépenses par catégorie"
            className="relative flex h-[16px] w-full items-center overflow-hidden rounded-[5px]"
          >
            {/* Stationary diagonal-hatched track spanning 100% behind the bars */}
            <div
              aria-hidden="true"
              className="bg-diagonal-hatch pointer-events-none absolute inset-0 rounded-[5px]"
            />

            {/* Colored category segments gliding over the stationary hatched track */}
            <div
              style={{
                width: isDepenseHovered ? "100%" : `${spentPercentTotal}%`,
                paddingRight: isDepenseHovered ? "0px" : "3px",
              }}
              className="relative z-10 flex h-full shrink-0 items-center transition-[width,padding] duration-[450ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
            >
              <motion.div
                key={data.key}
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={CHART_TRANSITION}
                className="flex h-full w-full origin-left items-center gap-[3px] bg-surface"
              >
                {expenseSegments.map((cat) => {
                  const isCatHovered = hoveredExpenseId === cat.id;
                  const isCatDimmed = hoveredExpenseId !== null && !isCatHovered;
                  return (
                    <Link
                      key={cat.id}
                      href={buildOperationsHref({ category: cat.id })}
                      aria-label={`Voir les opérations ${cat.label}`}
                      onMouseEnter={() => setHoveredExpenseId(cat.id)}
                      onMouseLeave={() => setHoveredExpenseId(null)}
                      onFocus={() => setHoveredExpenseId(cat.id)}
                      onBlur={() => setHoveredExpenseId(null)}
                      style={{
                        flex: `${cat.spent} 1 0%`,
                        backgroundColor: cat.color,
                      }}
                      className={`h-full cursor-pointer rounded-[5px] focus-visible:outline-none transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        isCatHovered
                          ? "brightness-115"
                          : isCatDimmed
                            ? "opacity-65"
                            : ""
                      }`}
                    />
                  );
                })}
              </motion.div>
            </div>
          </div>

          {/* Monthly spending ceiling marker */}
          <div
            aria-hidden="true"
            style={{ left: `${ceilingMarkerPercent}%` }}
            className={`pointer-events-none absolute top-1/2 z-20 h-[24px] w-[2px] -translate-x-1/2 -translate-y-1/2 rounded-full shadow-[0_0_0_2px_#121214] transition-[left,opacity,background-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              depense.ratioPercent > rawCeilingPercent
                ? "bg-negative"
                : "bg-foreground"
            } ${
              isDepenseHovered ? "opacity-65" : "opacity-100"
            }`}
          />
        </div>
      </article>

      {/* 4. Taux d'épargne */}
      <article className="group flex flex-col justify-between gap-5 rounded-[18px] border border-line bg-surface p-5 sm:p-6 sm:min-h-[218px] xl:min-h-[222px]">
        <div className="flex h-7 items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <PieChart className="h-[17px] w-[17px] shrink-0 text-[#a163f0] stroke-[1.75]" />
            <h2 className="truncate text-[15px] font-normal text-muted-foreground">
              Taux d&apos;épargne
            </h2>
          </div>
          <Link
            href="/investments"
            aria-label="Consulter l'épargne et les investissements"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-control text-muted-foreground transition-colors duration-200 hover:bg-control-hover hover:text-foreground"
          >
            <ArrowUpRight className="h-3.5 w-3.5 stroke-[1.75]" />
          </Link>
        </div>

        <div className="space-y-1">
          <p className="font-serif text-[36px] xl:text-[40px] font-semibold leading-[1.1] tracking-tight text-foreground tabular-nums">
            {formatPercent(tauxEpargne.value, 1)}
          </p>
          <p className="h-5 truncate text-[14px] leading-5 text-muted-foreground">
            {tauxEpargne.subtitle}
          </p>
        </div>

        {/* Violet smooth sparkline with round-dotted average reference + halo dot */}
        <div className="relative flex h-9 w-full items-center">
          {!hasSparkline ? (
            <div className="h-[2px] w-full bg-[radial-gradient(circle,rgba(255,255,255,0.14)_1px,transparent_1px)] bg-[length:6px_2px] bg-repeat-x" />
          ) : (
            <>
              <div
                aria-hidden="true"
                style={{ top: `${avgRateYPct}%` }}
                className="pointer-events-none absolute inset-x-0 -translate-y-1/2 h-[2px] bg-[radial-gradient(circle,rgba(255,255,255,0.18)_1px,transparent_1px)] bg-[length:5px_2px] bg-repeat-x"
              />
              <motion.div
                key={data.key}
                {...CHART_SWEEP_CLIP}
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
                  {sparkPoints.length > 1 && (
                    <path
                      d={`${sparkPath} L ${lastSparkPoint.x.toFixed(2)} ${sparkHeight} L ${sparkPoints[0].x.toFixed(2)} ${sparkHeight} Z`}
                      fill={`url(#${sparkGradId})`}
                    />
                  )}
                  <path
                    d={sparkPath}
                    fill="none"
                    stroke="#a163f0"
                    strokeWidth="2"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>
                {lastSparkPoint && (
                  <span
                    aria-hidden="true"
                    style={{
                      left: `${lastSparkPoint.x}%`,
                      top: `${lastSparkYPct}%`,
                    }}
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
  );
}
