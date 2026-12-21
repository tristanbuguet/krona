"use client";

import { useMemo, useState } from "react";
import { useEntryAnimation } from "@/components/ui/useEntryAnimation";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { formatDayShort, formatEuro, formatPercent } from "@/lib/format";
import { buildSmoothPath } from "@/lib/svgCharts";
import type {
  HomeComputedData,
  InvestmentRangeKey,
  SubscriptionItem,
} from "@/lib/financeTypes";
import { BLUR_SWAP_TRANSITION, CHART_SWEEP_CLIP } from "@/lib/chartMotion";
import { useSettings } from "@/components/SettingsProvider";
import { buildOperationsHref } from "@/lib/operationsLink";
import { DataRow } from "@/components/ui/DataRow";
import { TrendTriangle } from "@/components/ui/TrendTriangle";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import {
  CategoryBadgeIcon,
  SubscriptionBrandIcon,
} from "@/components/home/BrandAndCategoryIcons";
import { PALETTE } from "@/lib/palette";

type SubscriptionViewMode = "list" | "calendar";

const WEEKDAY_LABELS = ["L", "M", "M", "J", "V", "S", "D"] as const;

interface BottomWidgetsRowProps {
  data: HomeComputedData;
}

/** Logos affichés au plus dans une case du calendrier ; au-delà, un « +N ». */
const MAX_STACKED_LOGOS = 3;

export function BottomWidgetsRow({ data }: BottomWidgetsRowProps) {
  const entry = useEntryAnimation();
  const { settings } = useSettings();
  const router = useRouter();
  const [subView, setSubView] = useState<SubscriptionViewMode>("list");
  const [hoveredSubDay, setHoveredSubDay] = useState<number | null>(null);
  const [invRange, setInvRange] = useState<InvestmentRangeKey>("5j");
  const [hoveredInvIdx, setHoveredInvIdx] = useState<number | null>(null);

  const { abonnements, dernieresOperations, investissement } = data;
  const activeInvSeries = investissement.ranges[invRange];
  const hasInvPoints = activeInvSeries.points.length > 0;

  // Calendar grid computation for the active month (Monday-first)
  const { leadingSlots, totalRows, subsByDay } = useMemo(() => {
    const [yearStr, monthStr] = data.key.split("-");
    const year = Number(yearStr);
    const month = Number(monthStr);
    let offset = 0;
    if (Number.isFinite(year) && Number.isFinite(month) && month >= 1 && month <= 12) {
      const jsDay = new Date(year, month - 1, 1).getDay(); // 0=Sun..6=Sat
      offset = (jsDay + 6) % 7; // 0=Mon..6=Sun
    }
    const totalCells = offset + abonnements.daysInMonth;
    const rows = Math.max(5, Math.ceil(totalCells / 7));

    const map = new Map<number, SubscriptionItem[]>();
    for (const sub of abonnements.items) {
      const day = Math.max(1, Math.min(abonnements.daysInMonth, sub.billingDay));
      const existing = map.get(day);
      if (existing) {
        existing.push(sub);
      } else {
        map.set(day, [sub]);
      }
    }

    return { leadingSlots: offset, totalRows: rows, subsByDay: map };
  }, [data.key, abonnements.daysInMonth, abonnements.items]);

  const hoveredDaySubs =
    subView === "calendar" && hoveredSubDay !== null
      ? subsByDay.get(hoveredSubDay) ?? null
      : null;

  const hoveredDayDateLabel =
    hoveredSubDay !== null
      ? formatDayShort(`${data.key}-${String(hoveredSubDay).padStart(2, "0")}`)
      : "";

  const hoveredDayTotal = hoveredDaySubs
    ? hoveredDaySubs.reduce((sum, item) => sum + item.amount, 0)
    : 0;

  // Normalized 0..100 coordinates so the curve always spans 100% width and height cleanly
  const padY = 12;
  const minVal = hasInvPoints ? Math.min(...activeInvSeries.points) : 0;
  const maxVal = hasInvPoints ? Math.max(...activeInvSeries.points) : 0;
  const valSpan = Math.max(maxVal - minVal, 1);

  const invPoints = hasInvPoints
    ? activeInvSeries.points.map((val, idx) => {
        const x =
          (idx / Math.max(activeInvSeries.points.length - 1, 1)) * 100;
        const norm = (val - minVal) / valSpan;
        const y = 100 - padY - norm * (100 - padY * 2);
        return {
          x,
          y,
          xPct: x,
          yPct: y,
          value: val,
          label: activeInvSeries.labels[idx] ?? "",
        };
      })
    : [];

  const invPath = buildSmoothPath(invPoints);
  const firstInvPt = invPoints[0] ?? null;
  const lastInvPt = invPoints[invPoints.length - 1] ?? null;
  const activeInvPt =
    hoveredInvIdx !== null ? invPoints[hoveredInvIdx] ?? null : null;
  const displayDotPt = activeInvPt ?? lastInvPt;
  const baseInvVal =
    (hasInvPoints ? activeInvSeries.points[0] : 0) || investissement.totalValue;
  const hoveredInvDeltaPct = activeInvPt
    ? ((activeInvPt.value - baseInvVal) / Math.max(baseInvVal, 1)) * 100
    : null;
  const displayInvValue = activeInvPt
    ? activeInvPt.value
    : investissement.totalValue;

  return (
    <section
      aria-label="Abonnements, opérations récentes et investissements"
      className="grid grid-cols-1 gap-4 lg:grid-cols-3"
    >
      {/* 1. Abonnements */}
      <article className="flex flex-col gap-4 rounded-[18px] border border-line bg-surface p-5 sm:p-6">
        <div className="flex min-h-[32px] flex-wrap items-center justify-between gap-x-2.5 gap-y-3">
          <div className="flex min-w-0 flex-1 basis-[230px] items-center gap-2.5">
            <h2 className="shrink-0 text-[17px] font-semibold tracking-tight text-foreground">
              Abonnements
            </h2>
            <div className="@container relative h-5 min-w-0 flex-1 overflow-hidden pt-[1px]">
              <AnimatePresence mode="popLayout" initial={false}>
                {hoveredDaySubs && hoveredDaySubs.length > 0 ? (
                  <motion.div
                    key={`sub-hover-${data.key}-${hoveredSubDay}`}
                    initial={{ opacity: 0, y: 4, filter: "blur(6px)" }}
                    animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                    exit={{ opacity: 0, y: -4, filter: "blur(6px)" }}
                    transition={BLUR_SWAP_TRANSITION}
                    className="flex h-5 items-center gap-1.5 text-[12px] leading-5 whitespace-nowrap tabular-nums"
                  >
                    <span
                      aria-hidden="true"
                      style={{ backgroundColor: hoveredDaySubs[0].accentColor }}
                      className="h-1.5 w-1.5 shrink-0 rounded-full"
                    />
                    <span className="truncate font-medium text-foreground">
                      {hoveredDaySubs.map((s) => s.name).join(", ")}
                    </span>
                    <span className="shrink-0 text-muted-foreground">
                      · {hoveredDaySubs.every((s) => s.isProjected) ? "Prévu le" : "Payé le"}{" "}
                      {hoveredDayDateLabel} ·{" "}
                      {formatEuro(hoveredDayTotal, { decimals: 2 })}
                    </span>
                  </motion.div>
                ) : (
                  <motion.p
                    key={`sub-total-${data.key}-${subView}`}
                    initial={{ opacity: 0, y: 4, filter: "blur(6px)" }}
                    animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                    exit={{ opacity: 0, y: -4, filter: "blur(6px)" }}
                    transition={BLUR_SWAP_TRANSITION}
                    className="h-5 truncate text-[13px] leading-5 text-muted-foreground tabular-nums"
                  >
                    <span className="font-medium text-foreground">
                      {formatEuro(abonnements.totalMonthly, { decimals: 2 })}
                    </span>{" "}
                    / mois
                    {/* Le mois n'apparaît que s'il tient en entier à côté du total. */}
                    {subView === "calendar" ? (
                      <span className="hidden @[10.5rem]:inline"> · {data.monthLabel}</span>
                    ) : null}
                  </motion.p>
                )}
              </AnimatePresence>
            </div>
          </div>

          <SegmentedControl
            options={[
              { key: "list", label: "Liste" },
              { key: "calendar", label: "Calendrier" },
            ]}
            value={subView}
            onChange={(next) => {
              setSubView(next);
              setHoveredSubDay(null);
            }}
            ariaLabel="Vue des abonnements"
            className="shrink-0"
          />
        </div>

        <div className="relative h-[248px] min-h-0">
          <AnimatePresence mode="wait" initial={false}>
            {subView === "list" ? (
              <motion.div
                key="sub-view-list"
                initial={{ opacity: 0, y: 4, filter: "blur(6px)" }}
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                exit={{ opacity: 0, y: -4, filter: "blur(6px)" }}
                transition={BLUR_SWAP_TRANSITION}
                className="h-full"
              >
                {abonnements.items.length === 0 ? (
                  <div className="flex h-full items-center justify-center rounded-[12px] border border-dashed border-line px-4 text-center text-[13px] text-subtle">
                    {settings.bankConnected
                      ? "Aucun abonnement détecté ce mois-ci."
                      : "Connectez votre banque pour détecter vos abonnements."}
                  </div>
                ) : (
                  <div className="-mx-2.5 flex h-full flex-col gap-1 overflow-y-auto overflow-x-hidden px-2.5 no-scrollbar">
                    {abonnements.items.map((sub) => (
                      <DataRow
                        key={sub.id}
                        icon={
                          <SubscriptionBrandIcon
                            brandKey={sub.brandKey}
                            name={sub.name}
                            color={sub.accentColor}
                          />
                        }
                        accentColor={sub.accentColor}
                        iconVariant="raw"
                        title={sub.name}
                        subtitle={sub.nextPayment}
                        rightPrimary={formatEuro(sub.amount, { decimals: 2 })}
                        rightSecondary="/ mois"
                        rightInline
                        href={buildOperationsHref({ merchant: sub.name })}
                        ariaLabel={`Voir les prélèvements ${sub.name}`}
                        className="shrink-0"
                      />
                    ))}
                  </div>
                )}
              </motion.div>
            ) : (
              <motion.div
                key="sub-view-calendar"
                initial={{ opacity: 0, y: 4, filter: "blur(6px)" }}
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                exit={{ opacity: 0, y: -4, filter: "blur(6px)" }}
                transition={BLUR_SWAP_TRANSITION}
                onMouseLeave={() => setHoveredSubDay(null)}
                className="flex h-full flex-col gap-1.5 pt-1"
              >
                {/* Weekday header */}
                <div className="grid shrink-0 grid-cols-7 gap-1.5 pb-0.5 text-center text-[12px] font-medium text-faint">
                  {WEEKDAY_LABELS.map((lbl, idx) => (
                    <span key={`${lbl}-${idx}`}>{lbl}</span>
                  ))}
                </div>

                {/* Month grid */}
                <div
                  className="grid min-h-0 flex-1 grid-cols-7 gap-1.5"
                  style={{
                    gridTemplateRows: `repeat(${totalRows}, minmax(0, 1fr))`,
                  }}
                >
                  {Array.from({ length: totalRows * 7 }).map((_, cellIdx) => {
                    const dayNum = cellIdx - leadingSlots + 1;
                    if (dayNum < 1 || dayNum > abonnements.daysInMonth) {
                      return <div key={`empty-${cellIdx}`} aria-hidden="true" />;
                    }

                    const daySubs = subsByDay.get(dayNum);
                    const hasSubs = Boolean(daySubs && daySubs.length > 0);
                    const isToday =
                      abonnements.currentDay !== null &&
                      dayNum === abonnements.currentDay;
                    const isPast =
                      abonnements.currentDay === null ||
                      dayNum <= abonnements.currentDay;
                    const isHovered = hoveredSubDay === dayNum;

                    if (!hasSubs) {
                      return (
                        <div
                          key={`day-${dayNum}`}
                          aria-current={isToday ? "date" : undefined}
                          className="relative flex items-center justify-center rounded-[8px] text-[12px] tabular-nums select-none"
                        >
                          <span
                            className={
                              isToday
                                ? "inline-flex h-[22px] w-[22px] items-center justify-center rounded-full bg-foreground font-semibold leading-none text-surface"
                                : isPast
                                  ? "leading-none text-dim"
                                  : "leading-none text-subtle"
                            }
                          >
                            {dayNum}
                          </span>
                        </div>
                      );
                    }

                    const isProjectedDay = daySubs!.every((s) => Boolean(s.isProjected));
                    const isSettledPaid = !isProjectedDay;
                    const hiddenCount = Math.max(0, daySubs!.length - MAX_STACKED_LOGOS);
                    // Liseré des logos superposés : couleur de fond de la case.
                    const cellBg = isToday
                      ? isHovered ? "#2a2a33" : "#23232b"
                      : isSettledPaid
                        ? isHovered ? "#1e1e23" : "#161619"
                        : isHovered ? "#2e2e38" : "#23232c";
                    const dayLabel = formatDayShort(
                      `${data.key}-${String(dayNum).padStart(2, "0")}`
                    );
                    const dayTotal = daySubs!.reduce((s, item) => s + item.amount, 0);

                    return (
                      <button
                        key={`day-${dayNum}`}
                        type="button"
                        aria-current={isToday ? "date" : undefined}
                        aria-label={`${daySubs!.map((s) => s.name).join(", ")} · ${isProjectedDay ? "Prévu le" : "Payé le"} ${dayLabel} · ${formatEuro(dayTotal, { decimals: 2 })}`}
                        onMouseEnter={() => setHoveredSubDay(dayNum)}
                        onFocus={() => setHoveredSubDay(dayNum)}
                        onBlur={() => setHoveredSubDay(null)}
                        className={`group/day relative flex items-center justify-between gap-1 rounded-[8px] px-1.5 sm:px-2 transition-colors duration-150 cursor-default ${
                          isToday
                            ? isHovered
                              ? "bg-active"
                              : "bg-control-hover"
                            : isSettledPaid
                              ? isHovered
                                ? "bg-control"
                                : "bg-field"
                              : isHovered
                                ? "border border-dashed border-white/[0.18] bg-active"
                                : "border border-dashed border-white/[0.12] bg-control-hover"
                        }`}
                      >
                        <span
                          className={`shrink-0 text-[12px] leading-none tabular-nums ${
                            isToday
                              ? "inline-flex h-[20px] w-[20px] items-center justify-center rounded-full bg-foreground font-semibold text-surface"
                              : isSettledPaid
                                ? "text-dim"
                                : "font-semibold text-foreground"
                          }`}
                        >
                          {dayNum}
                        </span>

                        {/* Plusieurs abonnements le même jour : logos superposés, qui
                            s'écartent au survol de la case. */}
                        <span
                          className={`flex shrink-0 items-center justify-center transition-opacity duration-150 ${
                            isSettledPaid
                              ? isHovered
                                ? "opacity-85"
                                : "opacity-45 grayscale-[35%]"
                              : "opacity-100"
                          }`}
                        >
                          {daySubs!.slice(0, MAX_STACKED_LOGOS).map((sub, idx) => (
                            <span
                              key={`${sub.name}-${idx}`}
                              style={{
                                zIndex: MAX_STACKED_LOGOS - idx,
                                boxShadow: idx > 0 ? `0 0 0 2px ${cellBg}` : undefined,
                              }}
                              className={`relative flex shrink-0 rounded-[5px] transition-[margin] duration-200 ease-out ${
                                idx === 0 ? "" : isHovered ? "ml-[3px]" : "-ml-[8px]"
                              }`}
                            >
                              <SubscriptionBrandIcon
                                brandKey={sub.brandKey}
                                name={sub.name}
                                color={sub.accentColor}
                                className="h-[18px] w-[18px] sm:h-[20px] sm:w-[20px] xl:h-[22px] xl:w-[22px]"
                              />
                            </span>
                          ))}
                        </span>

                        {hiddenCount > 0 && (
                          <span className="absolute bottom-[2px] right-[3px] text-[12px] font-semibold leading-none text-text-soft tabular-nums">
                            +{hiddenCount}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </article>

      {/* 2. Dernières opérations */}
      <article className="flex flex-col gap-4 rounded-[18px] border border-line bg-surface p-5 sm:p-6">
        <div className="flex min-h-[32px] items-center justify-between gap-3">
          <h2 className="text-[17px] font-semibold tracking-tight text-foreground">
            Dernières opérations
          </h2>
          <Link
            href="/operations"
            className="text-[12px] font-medium text-muted-foreground transition-colors duration-150 hover:text-foreground"
          >
            Voir tout
          </Link>
        </div>

        {dernieresOperations.length === 0 ? (
          <div className="flex flex-1 min-h-[160px] items-center justify-center rounded-[12px] border border-dashed border-line px-4 text-center text-[13px] text-subtle">
            {settings.bankConnected
              ? "Aucune opération sur ce mois."
              : "Aucune opération importée."}
          </div>
        ) : (
          <div className="flex flex-col gap-1">
            {dernieresOperations.map((op) => (
              <DataRow
                key={op.id}
                icon={
                  <CategoryBadgeIcon
                    categoryKey={op.categoryKey}
                    color={op.accentColor}
                  />
                }
                accentColor={op.accentColor}
                title={op.merchant}
                subtitle={op.category}
                rightPrimary={formatEuro(op.amount, {
                  decimals: 2,
                  signed: true,
                })}
                rightPrimaryClassName={
                  op.isCredit ? "text-positive" : "text-foreground"
                }
                href={buildOperationsHref({ op: op.id })}
                ariaLabel={`Ouvrir l'opération ${op.merchant}`}
              />
            ))}
          </div>
        )}
      </article>

      {/* 3. Investissement : la carte entière mène au portefeuille (sauf le sélecteur de période).
          Masquée sur téléphone : l'onglet Investissements est à un pouce, en bas d'écran. */}
      <article
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("button, a")) return;
          router.push("/investments");
        }}
        className="hidden cursor-pointer md:flex flex-col gap-4 rounded-[18px] border border-line bg-surface p-5 sm:p-6 transition-colors duration-200 ease-out hover:bg-surface-raised"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[17px] font-semibold tracking-tight text-foreground">
            <Link
              href="/investments"
              className="rounded-[5px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/20"
            >
              Investissement
            </Link>
          </h2>

          {/* Timeframe segmented control */}
          <SegmentedControl
            options={[
              { key: "5j", label: "5 j" },
              { key: "1m", label: "1 mois" },
              { key: "1a", label: "1 an" },
            ]}
            value={invRange}
            onChange={(next) => {
              setInvRange(next);
              setHoveredInvIdx(null);
            }}
            ariaLabel="Période du portefeuille"
          />
        </div>

        {/* Portfolio valuation (updated inline on hover without layout shift) */}
        <div className="flex h-8 items-baseline gap-3">
          <p className="shrink-0 font-serif text-[36px] font-semibold leading-none tracking-tight text-foreground tabular-nums lg:text-[28px] xl:text-[36px]">
            {formatEuro(displayInvValue)}
          </p>
          <div className="relative h-5 flex-1 min-w-0 overflow-hidden">
            <AnimatePresence mode="popLayout" initial={false}>
              {activeInvPt && hoveredInvDeltaPct !== null ? (
                <motion.div
                  key={activeInvPt.label}
                  initial={{ opacity: 0, y: 4, filter: "blur(6px)" }}
                  animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                  exit={{ opacity: 0, y: -4, filter: "blur(6px)" }}
                  transition={BLUR_SWAP_TRANSITION}
                  className="flex h-5 items-center gap-1.5 text-[12px] leading-5 whitespace-nowrap tabular-nums"
                >
                  <span
                    className={`inline-flex items-center gap-1 font-medium ${
                      hoveredInvDeltaPct >= 0
                        ? "text-positive"
                        : "text-negative"
                    }`}
                  >
                    <TrendTriangle
                      direction={hoveredInvDeltaPct >= 0 ? "up" : "down"}
                    />
                    <span>{formatPercent(Math.abs(hoveredInvDeltaPct), 1)}</span>
                  </span>
                  <span className="truncate text-muted-foreground">
                    · {activeInvPt.label}
                  </span>
                </motion.div>
              ) : (
                <motion.span
                  key={`default-${invRange}`}
                  initial={{ opacity: 0, y: 4, filter: "blur(6px)" }}
                  animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                  exit={{ opacity: 0, y: -4, filter: "blur(6px)" }}
                  transition={BLUR_SWAP_TRANSITION}
                  className={`inline-flex h-5 items-center gap-1 truncate text-[12px] font-medium leading-5 tabular-nums ${
                    activeInvSeries.isPositive
                      ? "text-positive"
                      : "text-negative"
                  }`}
                >
                  <TrendTriangle
                    direction={activeInvSeries.isPositive ? "up" : "down"}
                  />
                  <span className="truncate">
                    {activeInvSeries.deltaLabel.replace(/^[+-]/, "")}
                  </span>
                </motion.span>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Compact portfolio curve aligned with the 4-row height of sibling cards */}
        {!hasInvPoints ? (
          <div className="flex flex-1 min-h-[136px] items-center justify-center rounded-[12px] border border-dashed border-line px-4 text-center text-[13px] text-subtle">
            Aucune donnée de portefeuille sur cette période.
          </div>
        ) : (
        <div className="flex flex-1 flex-col justify-end gap-2">
          <div
            className="relative h-[136px] w-full"
            onMouseLeave={() => setHoveredInvIdx(null)}
          >
            {/* Discrete vertical hover hairline */}
            {activeInvPt && (
              <div
                aria-hidden="true"
                style={{ left: `${activeInvPt.xPct}%` }}
                className="pointer-events-none absolute inset-y-0 z-10 w-px bg-white/15"
              />
            )}

            {/* Static subtle round-dotted horizontal gridlines */}
            {[25, 55, 85].map((yPos) => (
              <div
                key={yPos}
                aria-hidden="true"
                style={{ top: `${yPos}%` }}
                className="pointer-events-none absolute inset-x-0 -translate-y-1/2 h-[2px] bg-[radial-gradient(circle,rgba(255,255,255,0.08)_1px,transparent_1px)] bg-[length:6px_2px] bg-repeat-x"
              />
            ))}

            {/* Starting valuation horizontal reference line (round dots) */}
            {firstInvPt && (
              <div
                aria-hidden="true"
                style={{ top: `${firstInvPt.yPct}%` }}
                className="pointer-events-none absolute inset-x-0 -translate-y-1/2 h-[2px] bg-[radial-gradient(circle,rgba(255,255,255,0.22)_1px,transparent_1px)] bg-[length:5px_2px] bg-repeat-x"
              />
            )}

            <motion.div
              key={`${data.key}-${invRange}`}
              {...CHART_SWEEP_CLIP}
              initial={entry ? CHART_SWEEP_CLIP.initial : false}
              className="relative h-full w-full"
            >
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="h-full w-full overflow-visible"
                role="img"
                aria-label="Courbe d'évolution du portefeuille d'investissement"
              >
                <defs>
                  <linearGradient id="portfolioAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={PALETTE.brandBlue} stopOpacity="0.28" />
                    <stop offset="100%" stopColor={PALETTE.brandBlue} stopOpacity="0.01" />
                  </linearGradient>
                </defs>

                {/* Area fill */}
                {invPoints.length > 1 && (
                  <path
                    d={`${invPath} L 100 100 L 0 100 Z`}
                    fill="url(#portfolioAreaGrad)"
                  />
                )}

                {/* Main blue curve */}
                <path
                  d={invPath}
                  fill="none"
                  stroke={PALETTE.brandBlue}
                  strokeWidth="2.25"
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>

              {/* Crisp non-distorted HTML endpoint / hovered point */}
              {displayDotPt && (
                <span
                  aria-hidden="true"
                  style={{
                    left: `${displayDotPt.xPct}%`,
                    top: `${displayDotPt.yPct}%`,
                  }}
                  className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-1/2 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-brand-blue/30 transition-all duration-150 ease-[cubic-bezier(0.22,1,0.36,1)]"
                >
                  <span className="h-2 w-2 rounded-full bg-[#9eb2ff]" />
                </span>
              )}
            </motion.div>

            {/* Full-width invisible hover hit columns */}
            <div
              className="absolute inset-0 z-20 grid"
              style={{
                gridTemplateColumns: `repeat(${Math.max(invPoints.length, 1)}, minmax(0, 1fr))`,
              }}
            >
              {invPoints.map((pt, idx) => (
                <div
                  key={`${pt.label}-${idx}`}
                  onMouseEnter={() => setHoveredInvIdx(idx)}
                  className="h-full w-full cursor-pointer"
                />
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between text-[12px] text-subtle tabular-nums">
            {activeInvSeries.labels.map((lbl, idx) => (
              <span
                key={`${lbl}-${idx}`}
                className={
                  hoveredInvIdx === idx ? "font-medium text-foreground" : ""
                }
              >
                {lbl}
              </span>
            ))}
          </div>
        </div>
        )}
      </article>
    </section>
  );
}
