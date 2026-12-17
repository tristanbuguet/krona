"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { SlidersHorizontal } from "lucide-react";
import { formatEuro, roundPercentagesTo100 } from "@/lib/format";
import type { InvestmentsComputedData, PositionItem } from "@/lib/financeTypes";
import { CHART_TRANSITION } from "@/lib/chartMotion";
import {
  splitContribution,
  sumTargets,
  type AllocationTargets,
} from "@/lib/allocationTargets";
import { useSettings } from "@/components/SettingsProvider";
import {
  Modal,
  MODAL_BUTTON_PRIMARY_CLASS,
  MODAL_BUTTON_SECONDARY_CLASS,
} from "@/components/ui/Modal";
import { CloseButton } from "@/components/ui/CloseButton";

interface TargetAllocationCardProps {
  data: InvestmentsComputedData;
}

/**
 * Allocation cible : part réelle de chaque position contre la part visée, et répartition
 * du prochain versement DCA pour s'en rapprocher sans vendre.
 */
export function TargetAllocationCard({ data }: TargetAllocationCardProps) {
  const { settings, updateSettings } = useSettings();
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
  const tickerById = new Map(positions.map((p) => [p.id, p.ticker]));

  return (
    <article
      aria-label="Allocation cible"
      className="flex flex-col gap-4 rounded-[18px] border border-line bg-surface p-5 sm:p-6"
    >
      <div className="flex min-h-[32px] items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h2 className="text-[17px] font-semibold tracking-tight text-foreground">
            Allocation cible
          </h2>
          <p className="truncate text-[13px] text-muted-foreground">
            {hasTargets ? "Part réelle contre part visée" : "Fixe la répartition que tu vises"}
          </p>
        </div>
        {positions.length > 0 && (
          <button
            type="button"
            onClick={() => setEditorOpen(true)}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[8px] bg-control px-2.5 text-[12px] font-medium text-muted-foreground transition-colors duration-200 hover:bg-control-hover hover:text-foreground active:scale-[0.98] cursor-pointer"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 stroke-[1.75]" />
            {hasTargets ? "Ajuster" : "Définir"}
          </button>
        )}
      </div>

      {positions.length === 0 ? (
        <div className="flex flex-1 min-h-[200px] items-center justify-center rounded-[12px] border border-dashed border-line px-4 text-center text-[13px] text-subtle">
          Aucune position à répartir.
        </div>
      ) : (
        <>
          <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-1 no-scrollbar">
            {positions.map((pos, idx) => {
              const real = realShares[idx] ?? 0;
              const target = hasTargets ? ((targets[pos.id] ?? 0) / targetSum) * 100 : null;
              const color = pos.accentColor || "#4566ff";
              const isDimmed = hoveredId !== null && hoveredId !== pos.id;
              const diff = target !== null ? real - target : 0;
              return (
                <div
                  key={pos.id}
                  onMouseEnter={() => setHoveredId(pos.id)}
                  onMouseLeave={() => setHoveredId(null)}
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
                      key={`${data.key}-${pos.id}`}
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

          <div className="rounded-[12px] bg-control px-3.5 py-3 text-[12.5px] leading-snug text-muted-foreground tabular-nums">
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
        positions={positions}
        realShares={realShares}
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

function AllocationTargetsModal({
  open,
  positions,
  realShares,
  targets,
  onClose,
  onSave,
}: {
  open: boolean;
  positions: PositionItem[];
  realShares: number[];
  targets: AllocationTargets;
  onClose: () => void;
  onSave: (targets: AllocationTargets) => void;
}) {
  const titleId = useId();
  const [draft, setDraft] = useState<Record<string, string>>({});

  // À l'ouverture : cibles actuelles, ou la répartition réelle comme point de départ.
  useEffect(() => {
    if (!open) return;
    const hasAny = positions.some((p) => (targets[p.id] ?? 0) > 0);
    setDraft(
      Object.fromEntries(
        positions.map((p, idx) => [
          p.id,
          String(hasAny ? targets[p.id] ?? 0 : realShares[idx] ?? 0),
        ])
      )
    );
  }, [open, positions, targets, realShares]);

  const values = positions.map((p) => {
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
          {positions.map((pos, idx) => (
            <label
              key={pos.id}
              className="flex items-center justify-between gap-3 rounded-[12px] bg-control px-3.5 py-2.5"
            >
              <span className="min-w-0">
                <span className="block truncate text-[13.5px] font-medium text-foreground">{pos.ticker}</span>
                <span className="block truncate text-[11.5px] text-subtle tabular-nums">
                  Actuel {realShares[idx] ?? 0} %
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
                  aria-label={`Cible pour ${pos.ticker}`}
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
                onSave(Object.fromEntries(positions.map((p, idx) => [p.id, values[idx]])))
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
