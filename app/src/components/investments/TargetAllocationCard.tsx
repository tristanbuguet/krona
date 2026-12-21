"use client";

import { useMemo, useState } from "react";
import { useEntryAnimation } from "@/components/ui/useEntryAnimation";
import { AnimatePresence, motion } from "framer-motion";
import { formatEuro, roundPercentagesTo100 } from "@/lib/format";
import type { InvestmentsComputedData, PositionItem } from "@/lib/financeTypes";
import { BLUR_SWAP_TRANSITION, CHART_DURATION, CHART_EASE, CHART_TRANSITION } from "@/lib/chartMotion";
import {
  buildAllocationRows,
  buildDonutArcs,
  describeArc,
  splitContribution,
  sumTargets,
  type AllocationRow,
  type AllocationTargets,
} from "@/lib/allocationTargets";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { useSettings } from "@/components/SettingsProvider";
import { PALETTE } from "@/lib/palette";

interface TargetAllocationCardProps {
  data: InvestmentsComputedData;
}

type AllocationChartKey = "bars" | "donut";

const CHART_OPTIONS = [
  { key: "bars", label: "Barres" },
  { key: "donut", label: "Donut" },
] as const satisfies ReadonlyArray<{ key: AllocationChartKey; label: string }>;

/**
 * Allocation cible : part réelle de chaque position contre la part visée, en barres ou en
 * donut, et répartition du prochain versement DCA pour s'en rapprocher sans vendre.
 */
export function TargetAllocationCard({ data }: TargetAllocationCardProps) {
  const { settings } = useSettings();
  const [chart, setChart] = useState<AllocationChartKey>("bars");
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const positions = useMemo(
    () => [...data.positions].sort((a, b) => b.value - a.value),
    [data.positions]
  );
  const realShares = useMemo(
    () => roundPercentagesTo100(positions.map((p) => p.value), 0),
    [positions]
  );
  const targets = settings.allocationTargets;
  const targetSum = sumTargets(targets, positions.map((p) => p.id));
  const hasTargets = targetSum > 0;

  const split = useMemo(
    () => (hasTargets ? splitContribution(positions, targets, settings.monthlyDcaGoal) : []),
    [hasTargets, positions, targets, settings.monthlyDcaGoal]
  );
  const donutRows = useMemo(
    () =>
      buildAllocationRows(
        positions.map((p) => ({ id: p.id, label: p.ticker, value: p.value, color: p.accentColor })),
        targets
      ),
    [positions, targets]
  );
  const tickerById = new Map(positions.map((p) => [p.id, p.ticker]));
  const totalValue = positions.reduce((sum, p) => sum + p.value, 0);

  // Survol d'une position : le sous-titre donne son montant et l'écart en euros à la cible,
  // ce que les barres et le donut ne montrent pas.
  const hoveredIdx = positions.findIndex((p) => p.id === hoveredId);
  const hoveredPos = hoveredIdx >= 0 ? positions[hoveredIdx] : null;
  const hoveredGapEur =
    hoveredPos && hasTargets
      ? ((targets[hoveredPos.id] ?? 0) / targetSum) * totalValue - hoveredPos.value
      : null;

  return (
    <article
      aria-label="Allocation cible"
      className="flex flex-col gap-4 rounded-[18px] border border-line bg-surface p-5 sm:p-6"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h2 className="text-[17px] font-semibold tracking-tight text-foreground">
            Allocation cible
          </h2>
          <div className="relative h-5 overflow-hidden">
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.p
                key={hoveredPos?.id ?? `default-${chart}`}
                initial={{ opacity: 0, y: 5, filter: "blur(6px)" }}
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                exit={{ opacity: 0, y: -5, filter: "blur(6px)" }}
                transition={BLUR_SWAP_TRANSITION}
                className="flex h-5 items-center gap-2 text-[13px] leading-5 whitespace-nowrap text-muted-foreground tabular-nums"
              >
                {hoveredPos ? (
                  <>
                    <span
                      aria-hidden="true"
                      style={{ backgroundColor: hoveredPos.accentColor || PALETTE.brandBlue }}
                      className="h-2 w-2 shrink-0 rounded-full"
                    />
                    <span className="truncate">
                      <strong className="font-medium text-foreground">{hoveredPos.ticker}</strong>
                      {" · "}
                      {formatEuro(hoveredPos.value)}
                      {hoveredGapEur !== null &&
                        (Math.abs(hoveredGapEur) < 1
                          ? " · à la cible"
                          : hoveredGapEur > 0
                            ? ` · ${formatEuro(hoveredGapEur)} sous la cible`
                            : ` · ${formatEuro(-hoveredGapEur)} au-dessus`)}
                    </span>
                  </>
                ) : (
                  <span className="truncate">
                    {!hasTargets
                      ? "Aucune cible réglée"
                      : chart === "donut"
                        ? "Réel à l'extérieur, cible à l'intérieur"
                        : "Part réelle contre part visée"}
                  </span>
                )}
              </motion.p>
            </AnimatePresence>
          </div>
        </div>
        {positions.length > 0 && (
          <div className="flex shrink-0 items-center gap-2">
            <SegmentedControl
              options={CHART_OPTIONS}
              value={chart}
              onChange={(next) => {
                setChart(next);
                setHoveredId(null);
              }}
              ariaLabel="Affichage en barres ou en donut"
            />
          </div>
        )}
      </div>

      {/* Hauteur fixe, comme les cartes voisines : passer des barres au donut ne bouge rien. */}
      <div className="flex h-[248px] min-h-0 flex-col gap-4">
      {positions.length === 0 ? (
        <div className="flex flex-1 items-center justify-center rounded-[12px] border border-dashed border-line px-4 text-center text-[13px] text-subtle">
          Aucune position à répartir.
        </div>
      ) : (
        <>
          {chart === "donut" ? (
            <AllocationDonutView
              rows={donutRows}
              hasTargets={hasTargets}
              hoveredId={hoveredId}
              onHover={setHoveredId}
              animationKey={data.key}
            />
          ) : (
            <PositionBarsView
              positions={positions}
              realShares={realShares}
              targets={targets}
              targetSum={targetSum}
              hasTargets={hasTargets}
              hoveredId={hoveredId}
              onHover={setHoveredId}
              animationKey={data.key}
            />
          )}

          {/* Sans cible, pas de bandeau : le sous-titre et le bouton de réglage suffisent. */}
          {hasTargets && (
          <div className="mt-auto rounded-[12px] bg-control px-3.5 py-3 text-[12px] leading-snug text-muted-foreground tabular-nums">
            {settings.monthlyDcaGoal <= 0 ? (
              <>Définis un objectif DCA mensuel dans les paramètres pour répartir tes versements.</>
            ) : split.length === 0 ? (
              <>Portefeuille à la cible.</>
            ) : (
              <>
                Prochain versement de{" "}
                <span className="font-medium text-foreground">{formatEuro(settings.monthlyDcaGoal)}</span> :{" "}
                {split.map((s, i) => (
                  <span key={s.id}>
                    {i > 0 && (i === split.length - 1 ? " et " : ", ")}
                    <span className="font-medium text-foreground">{formatEuro(s.amount)}</span> sur{" "}
                    {tickerById.get(s.id) ?? s.id}
                  </span>
                ))}
              </>
            )}
          </div>
          )}
        </>
      )}
      </div>

    </article>
  );
}

const DONUT_SIZE = 168;
const OUTER_STROKE = 16;
const OUTER_RADIUS = DONUT_SIZE / 2 - OUTER_STROKE / 2 - 2;
const INNER_STROKE = 4;
const INNER_RADIUS = OUTER_RADIUS - OUTER_STROKE / 2 - 8;

function AllocationDonutView({
  rows,
  hasTargets,
  hoveredId,
  onHover,
  animationKey,
}: {
  rows: AllocationRow[];
  hasTargets: boolean;
  hoveredId: string | null;
  onHover: (id: string | null) => void;
  animationKey: string;
}) {
  const entry = useEntryAnimation();
  const realArcs = buildDonutArcs(rows.map((r) => r.value));
  const targetArcs = hasTargets ? buildDonutArcs(rows.map((r) => r.targetPct ?? 0)) : [];
  const hovered = rows.find((r) => r.id === hoveredId) ?? null;
  const total = rows.reduce((sum, r) => sum + r.value, 0);
  const c = DONUT_SIZE / 2;

  return (
    <div className="flex min-h-0 flex-1 items-center gap-6" onMouseLeave={() => onHover(null)}>
      <div className="relative shrink-0" style={{ width: DONUT_SIZE, height: DONUT_SIZE }}>
        <svg
          width={DONUT_SIZE}
          height={DONUT_SIZE}
          viewBox={`0 0 ${DONUT_SIZE} ${DONUT_SIZE}`}
          role="img"
          aria-label={rows
            .map(
              (r) =>
                `${r.label} ${r.realPct} %${r.targetPct !== null ? `, cible ${Math.round(r.targetPct)} %` : ""}`
            )
            .join(" ; ")}
        >
          <circle cx={c} cy={c} r={OUTER_RADIUS} fill="none" stroke={PALETTE.control} strokeWidth={OUTER_STROKE} />
          {hasTargets && (
            <circle cx={c} cy={c} r={INNER_RADIUS} fill="none" stroke={PALETTE.control} strokeWidth={INNER_STROKE} />
          )}
          {rows.map((r, idx) => {
            const arc = realArcs[idx];
            if (!arc) return null;
            const isDimmed = hoveredId !== null && hoveredId !== r.id;
            return (
              <motion.path
                key={`${animationKey}-real-${r.id}`}
                d={describeArc(c, c, OUTER_RADIUS, arc.startAngle, arc.endAngle)}
                fill="none"
                stroke={r.color}
                strokeWidth={hoveredId === r.id ? OUTER_STROKE + 4 : OUTER_STROKE}
                initial={entry ? { pathLength: 0 } : false}
                animate={{ pathLength: 1, opacity: isDimmed ? 0.3 : 1 }}
                transition={{ pathLength: { duration: CHART_DURATION, ease: CHART_EASE, delay: idx * 0.03 }, opacity: { duration: 0.2 } }}
                onMouseEnter={() => onHover(r.id)}
                className="cursor-pointer transition-[stroke-width] duration-200 ease-out"
              />
            );
          })}
          {rows.map((r, idx) => {
            const arc = targetArcs[idx];
            if (!arc) return null;
            const isDimmed = hoveredId !== null && hoveredId !== r.id;
            return (
              <motion.path
                key={`${animationKey}-target-${r.id}`}
                d={describeArc(c, c, INNER_RADIUS, arc.startAngle, arc.endAngle)}
                fill="none"
                stroke={r.color}
                strokeWidth={INNER_STROKE}
                strokeLinecap="round"
                initial={entry ? { pathLength: 0 } : false}
                animate={{ pathLength: 1, opacity: isDimmed ? 0.2 : 0.7 }}
                transition={{ pathLength: { duration: CHART_DURATION, ease: CHART_EASE, delay: 0.08 + idx * 0.03 }, opacity: { duration: 0.2 } }}
                onMouseEnter={() => onHover(r.id)}
              />
            );
          })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-7 text-center">
          {hovered ? (
            <>
              <span className="max-w-full truncate text-[12px] text-muted-foreground">{hovered.label}</span>
              <span className="font-serif text-[28px] font-semibold leading-tight tracking-tight text-foreground tabular-nums">
                {hovered.realPct} %
              </span>
              {hovered.targetPct !== null && (
                <span className="text-[12px] text-subtle tabular-nums">cible {Math.round(hovered.targetPct)} %</span>
              )}
            </>
          ) : (
            <>
              <span className="font-serif text-[21px] font-semibold leading-tight tracking-tight text-foreground tabular-nums">
                {formatEuro(total)}
              </span>
              <span className="text-[12px] text-subtle tabular-nums">
                {rows.length} {rows.length > 1 ? "positions" : "position"}
              </span>
            </>
          )}
        </div>
      </div>

      <ul className="-mx-2 flex max-h-full min-w-0 flex-1 flex-col gap-0.5 overflow-y-auto no-scrollbar">
        {rows.map((r) => {
          const diff = r.targetPct !== null ? r.realPct - r.targetPct : 0;
          return (
            <li
              key={r.id}
              onMouseEnter={() => onHover(r.id)}
              className={`flex items-center justify-between gap-2 rounded-[8px] px-2 py-1.5 text-[13px] transition-colors duration-200 ease-out ${
                hoveredId === r.id ? "bg-control" : ""
              }`}
            >
              <span className="flex min-w-0 items-center gap-2">
                <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: r.color }} />
                <span className="truncate font-medium text-foreground">{r.label}</span>
              </span>
              <span className="shrink-0 text-muted-foreground tabular-nums">
                <span className="font-medium text-foreground">{r.realPct} %</span>
                {r.targetPct !== null && (
                  <span className={Math.abs(diff) >= 2 && diff < 0 ? "text-brand-blue" : "text-subtle"}>
                    {" "}/ {Math.round(r.targetPct)} %
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function PositionBarsView({
  positions,
  realShares,
  targets,
  targetSum,
  hasTargets,
  hoveredId,
  onHover,
  animationKey,
}: {
  positions: PositionItem[];
  realShares: number[];
  targets: AllocationTargets;
  targetSum: number;
  hasTargets: boolean;
  hoveredId: string | null;
  onHover: (id: string | null) => void;
  animationKey: string;
}) {
  const entry = useEntryAnimation();
  return (
    <div className="-mx-1 flex min-h-0 flex-1 flex-col overflow-y-auto px-1 py-1 no-scrollbar">
      {/* Les lignes se répartissent sur la hauteur libre, et défilent s'il y en a trop. */}
      <div className="flex flex-1 flex-col justify-around gap-4">
      {positions.map((pos, idx) => {
        const real = realShares[idx] ?? 0;
        const target = hasTargets ? ((targets[pos.id] ?? 0) / targetSum) * 100 : null;
        const color = pos.accentColor || PALETTE.brandBlue;
        const diff = target !== null ? real - target : 0;
        return (
          <div
            key={pos.id}
            onMouseEnter={() => onHover(pos.id)}
            onMouseLeave={() => onHover(null)}
          >
            <div className="flex items-baseline justify-between gap-2 text-[13px]">
              <span className="truncate font-medium text-foreground">
                {pos.ticker}
                <span className="ml-1.5 font-normal text-subtle">{pos.name}</span>
              </span>
              <span className="shrink-0 tabular-nums text-muted-foreground">
                <span className="font-medium text-foreground">{real} %</span>
                {target !== null && (
                  <>
                    {" "}
                    · cible {Math.round(target)} %
                    {Math.abs(diff) >= 2 && (
                      <span className={diff < 0 ? "text-brand-blue" : "text-subtle"}>
                        {" "}({diff > 0 ? "+" : "−"}{Math.round(Math.abs(diff))})
                      </span>
                    )}
                  </>
                )}
              </span>
            </div>
            <div className="relative mt-2 h-[14px] w-full rounded-[5px]">
              {/* Reste de la piste strié, comme la barre du suivi DCA */}
              <div aria-hidden="true" className="bg-diagonal-hatch pointer-events-none absolute inset-0 rounded-[5px]" />
              <motion.div
                key={`${animationKey}-${pos.id}`}
                initial={entry ? { width: "0%" } : false}
                animate={{ width: `${Math.min(100, real)}%` }}
                transition={CHART_TRANSITION}
                style={{ backgroundColor: color }}
                className={`relative h-full rounded-[5px] transition-[filter] duration-200 ease-out ${
                  hoveredId === pos.id ? "brightness-115" : ""
                }`}
              />
              {target !== null && (
                <span
                  aria-hidden="true"
                  style={{ left: `${Math.min(99.5, Math.max(0.5, target))}%` }}
                  className="absolute top-1/2 h-[22px] w-[2px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground shadow-[0_0_0_2px_#121214] transition-[left] duration-300 ease-out"
                />
              )}
            </div>
          </div>
        );
      })}
      </div>
    </div>
  );
}
