"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { SlidersHorizontal } from "lucide-react";
import { formatEuro, roundPercentagesTo100 } from "@/lib/format";
import type { InvestmentsComputedData, PositionItem } from "@/lib/financeTypes";
import { CHART_EASE, CHART_TRANSITION } from "@/lib/chartMotion";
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
import {
  Modal,
  MODAL_BUTTON_PRIMARY_CLASS,
  MODAL_BUTTON_SECONDARY_CLASS,
} from "@/components/ui/Modal";
import { CloseButton } from "@/components/ui/CloseButton";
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
  const { settings, updateSettings } = useSettings();
  const [chart, setChart] = useState<AllocationChartKey>("bars");
  const [editorOpen, setEditorOpen] = useState(false);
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
          <p className="truncate text-[13px] text-muted-foreground">
            {!hasTargets
              ? "Fixe la répartition que tu vises"
              : chart === "donut"
                ? "Réel à l'extérieur, cible à l'intérieur"
                : "Part réelle contre part visée"}
          </p>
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
            <button
              type="button"
              onClick={() => setEditorOpen(true)}
              aria-label={hasTargets ? "Ajuster la cible" : "Définir la cible"}
              className="flex h-[32px] w-[32px] shrink-0 items-center justify-center rounded-[8px] bg-control text-muted-foreground transition-colors duration-200 hover:bg-control-hover hover:text-foreground active:scale-[0.98] cursor-pointer"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 stroke-[1.75]" />
            </button>
          </div>
        )}
      </div>

      {positions.length === 0 ? (
        <div className="flex flex-1 min-h-[200px] items-center justify-center rounded-[12px] border border-dashed border-line px-4 text-center text-[13px] text-subtle">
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

          <div className="mt-auto rounded-[12px] bg-control px-3.5 py-3 text-[12px] leading-snug text-muted-foreground tabular-nums">
            {!hasTargets ? (
              <>Avec une cible, Krona te dit où placer chaque versement pour la rejoindre sans vendre.</>
            ) : settings.monthlyDcaGoal <= 0 ? (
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
        </>
      )}

      <AllocationTargetsModal
        open={editorOpen}
        items={positions.map((p, idx) => ({ id: p.id, label: p.ticker, realPct: realShares[idx] ?? 0 }))}
        targets={targets}
        onClose={() => setEditorOpen(false)}
        onSave={(next) => {
          updateSettings({ allocationTargets: next });
          setEditorOpen(false);
        }}
      />
    </article>
  );
}

const DONUT_SIZE = 140;
const OUTER_RADIUS = 60;
const OUTER_STROKE = 13;
const INNER_RADIUS = 44;
const INNER_STROKE = 4;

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
  const realArcs = buildDonutArcs(rows.map((r) => r.value));
  const targetArcs = hasTargets ? buildDonutArcs(rows.map((r) => r.targetPct ?? 0)) : [];
  const hovered = rows.find((r) => r.id === hoveredId) ?? null;
  const total = rows.reduce((sum, r) => sum + r.value, 0);
  const c = DONUT_SIZE / 2;

  return (
    <div className="flex flex-1 items-center gap-5" onMouseLeave={() => onHover(null)}>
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
                strokeWidth={hoveredId === r.id ? OUTER_STROKE + 3 : OUTER_STROKE}
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1, opacity: isDimmed ? 0.3 : 1 }}
                transition={{ pathLength: { duration: 0.6, ease: CHART_EASE, delay: idx * 0.05 }, opacity: { duration: 0.2 } }}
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
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1, opacity: isDimmed ? 0.2 : 0.7 }}
                transition={{ pathLength: { duration: 0.6, ease: CHART_EASE, delay: 0.15 + idx * 0.05 }, opacity: { duration: 0.2 } }}
                onMouseEnter={() => onHover(r.id)}
              />
            );
          })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-7 text-center">
          {hovered ? (
            <>
              <span className="max-w-full truncate text-[12px] text-muted-foreground">{hovered.label}</span>
              <span className="text-[17px] font-semibold leading-tight text-foreground tabular-nums">
                {hovered.realPct} %
              </span>
              {hovered.targetPct !== null && (
                <span className="text-[11px] text-subtle tabular-nums">cible {Math.round(hovered.targetPct)} %</span>
              )}
            </>
          ) : (
            <>
              <span className="text-[15px] font-semibold leading-tight text-foreground tabular-nums">
                {formatEuro(total)}
              </span>
              <span className="text-[11px] text-subtle">{rows.length} positions</span>
            </>
          )}
        </div>
      </div>

      <ul className="flex min-w-0 flex-1 flex-col gap-1">
        {rows.map((r) => {
          const diff = r.targetPct !== null ? r.realPct - r.targetPct : 0;
          const isDimmed = hoveredId !== null && hoveredId !== r.id;
          return (
            <li
              key={r.id}
              onMouseEnter={() => onHover(r.id)}
              className={`flex items-center justify-between gap-2 rounded-[8px] py-1 text-[13px] transition-opacity duration-200 ${
                isDimmed ? "opacity-45" : ""
              }`}
            >
              <span className="flex min-w-0 items-center gap-2">
                <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: r.color }} />
                <span className="truncate text-foreground">{r.label}</span>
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
  return (
    <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-1 no-scrollbar">
      {positions.map((pos, idx) => {
        const real = realShares[idx] ?? 0;
        const target = hasTargets ? ((targets[pos.id] ?? 0) / targetSum) * 100 : null;
        const color = pos.accentColor || PALETTE.brandBlue;
        const isDimmed = hoveredId !== null && hoveredId !== pos.id;
        const diff = target !== null ? real - target : 0;
        return (
          <div
            key={pos.id}
            onMouseEnter={() => onHover(pos.id)}
            onMouseLeave={() => onHover(null)}
            className={`transition-opacity duration-200 ${isDimmed ? "opacity-55" : ""}`}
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
            <div className="relative mt-1.5 h-[8px] w-full rounded-full bg-control">
              <motion.div
                key={`${animationKey}-${pos.id}`}
                initial={{ width: "0%" }}
                animate={{ width: `${Math.min(100, real)}%` }}
                transition={CHART_TRANSITION}
                style={{ backgroundColor: color }}
                className="h-full rounded-full"
              />
              {target !== null && (
                <span
                  aria-hidden="true"
                  style={{ left: `${Math.min(99.5, Math.max(0.5, target))}%` }}
                  className="absolute top-1/2 h-[16px] w-[2px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground shadow-[0_0_0_2px_#121214] transition-[left] duration-300 ease-out"
                />
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

interface AllocationEditorItem {
  id: string;
  label: string;
  realPct: number;
}

function AllocationTargetsModal({
  open,
  items,
  targets,
  onClose,
  onSave,
}: {
  open: boolean;
  items: AllocationEditorItem[];
  targets: AllocationTargets;
  onClose: () => void;
  onSave: (targets: AllocationTargets) => void;
}) {
  const titleId = useId();
  const [draft, setDraft] = useState<Record<string, string>>({});

  // À l'ouverture : cibles actuelles, ou la répartition réelle comme point de départ.
  // Ne se relance qu'à l'ouverture, pour ne pas écraser la saisie à chaque rendu.
  useEffect(() => {
    if (!open) return;
    const hasAny = items.some((item) => (targets[item.id] ?? 0) > 0);
    setDraft(
      Object.fromEntries(
        items.map((item) => [item.id, String(hasAny ? targets[item.id] ?? 0 : item.realPct)])
      )
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const values = items.map((p) => {
    const parsed = Number((draft[p.id] ?? "").replace(",", "."));
    return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
  });
  const total = Math.round(values.reduce((sum, v) => sum + v, 0) * 10) / 10;
  const isValid = Math.abs(total - 100) < 0.05;

  return (
    <Modal open={open} onClose={onClose} ariaLabelledBy={titleId} maxWidthClassName="max-w-sm">
      <div className="flex flex-col gap-5">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 id={titleId} className="text-[17px] font-semibold tracking-tight text-foreground">
              Allocation cible
            </h2>
            <p className="text-[13px] text-muted-foreground">Part visée de chaque position, total de 100 %.</p>
          </div>
          <CloseButton onClick={onClose} />
        </div>

        <div className="flex max-h-[320px] flex-col gap-2 overflow-y-auto no-scrollbar">
          {items.map((pos) => (
            <label
              key={pos.id}
              className="flex items-center justify-between gap-3 rounded-[12px] bg-control px-3.5 py-2.5"
            >
              <span className="min-w-0">
                <span className="block truncate text-[14px] font-medium text-foreground">{pos.label}</span>
                <span className="block truncate text-[12px] text-subtle tabular-nums">
                  Actuel {pos.realPct} %
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-1.5">
                <input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  max={100}
                  step={1}
                  value={draft[pos.id] ?? ""}
                  onChange={(e) => setDraft((prev) => ({ ...prev, [pos.id]: e.target.value }))}
                  aria-label={`Cible pour ${pos.label}`}
                  className="w-16 rounded-[8px] bg-surface px-2.5 py-1.5 text-right text-[14px] font-medium text-foreground tabular-nums focus:outline-none focus-visible:ring-2 focus-visible:ring-white/15"
                />
                <span className="text-[13px] text-subtle">%</span>
              </span>
            </label>
          ))}
        </div>

        <div className="flex items-center justify-between gap-3">
          <span
            className={`text-[13px] font-medium tabular-nums ${isValid ? "text-positive" : "text-negative"}`}
          >
            Total {total.toLocaleString("fr-FR")} %
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => onSave({})}
              className={MODAL_BUTTON_SECONDARY_CLASS}
            >
              Effacer
            </button>
            <button
              type="button"
              disabled={!isValid}
              onClick={() =>
                onSave(Object.fromEntries(items.map((p, idx) => [p.id, values[idx]])))
              }
              className={MODAL_BUTTON_PRIMARY_CLASS}
            >
              Enregistrer
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
