"use client";

import { useState } from "react";
import { useEntryAnimation } from "@/components/ui/useEntryAnimation";
import { motion, AnimatePresence } from "framer-motion";
import { formatEuro } from "@/lib/format";
import type { InvestmentsComputedData } from "@/lib/financeTypes";
import { BLUR_SWAP_TRANSITION, CHART_TRANSITION } from "@/lib/chartMotion";
import { useSettings } from "@/components/SettingsProvider";
import { MiniProgressRing } from "@/components/ui/MiniProgressRing";
import { PALETTE } from "@/lib/palette";

interface DcaMonthlyCardProps {
  data: InvestmentsComputedData;
}

export function DcaMonthlyCard({ data }: DcaMonthlyCardProps) {
  const entry = useEntryAnimation();
  const { settings } = useSettings();
  const [hoveredMonthIdx, setHoveredMonthIdx] = useState<number | null>(null);

  const { dca } = data;
  const plannedTarget = settings.monthlyDcaGoal;
  const hasGoal = plannedTarget > 0;
  const remaining = Math.max(0, plannedTarget - dca.invested);
  const progressPct = hasGoal
    ? Math.min(100, Math.round((dca.invested / plannedTarget) * 100))
    : 0;
  const isComplete = hasGoal && remaining === 0;

  const historyItems = dca.history.map((item, idx) =>
    idx === dca.history.length - 1 ? { ...item, planned: plannedTarget } : item
  );
  const maxHistoryInvested = Math.max(
    ...historyItems.map((item) => item.invested),
    0
  );

  const hoveredMonth =
    hoveredMonthIdx !== null ? historyItems[hoveredMonthIdx] ?? null : null;

  return (
    <article
      onMouseLeave={() => setHoveredMonthIdx(null)}
      className="flex flex-col gap-4 rounded-[18px] border border-line bg-surface p-5 sm:p-6"
    >
      {/* Header */}
      <div className="flex min-h-[32px] items-center justify-between gap-3">
        <h2 className="text-[17px] font-semibold tracking-tight text-foreground">
          Suivi DCA mensuel
        </h2>
        <span
          className={`inline-flex items-center gap-1.5 text-[13px] font-medium tabular-nums ${
            !hasGoal
              ? "text-subtle"
              : isComplete
                ? "text-positive"
                : "text-muted-foreground"
          }`}
        >
          <span>{hasGoal ? `${progressPct} % réalisé` : "Sans objectif"}</span>
          <MiniProgressRing
            percentage={progressPct}
            color={!hasGoal ? PALETTE.dim : isComplete ? PALETTE.positive : PALETTE.brandBlue}
            size={13}
          />
        </span>
      </div>

      {/* Body aligned with Home bottom cards (h-[248px]) */}
      <div className="flex h-[248px] min-h-0 flex-col justify-between gap-3">
        {/* Headline & inline hover subtitle */}
      <div className="space-y-2">
        <div className="flex items-baseline gap-2">
          <p className="font-serif text-[36px] font-semibold leading-none tracking-tight text-foreground tabular-nums">
            {formatEuro(hoveredMonth ? hoveredMonth.invested : dca.invested)}
          </p>
          <span className="text-[14px] text-muted-foreground tabular-nums">
            / {formatEuro(hoveredMonth ? hoveredMonth.planned : plannedTarget)}{" "}
            prévus
          </span>
        </div>

        <div className="relative h-5 overflow-hidden">
          <AnimatePresence mode="popLayout" initial={false}>
            {hoveredMonth ? (
              <motion.p
                key={hoveredMonth.month}
                initial={{ opacity: 0, y: 4, filter: "blur(6px)" }}
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                exit={{ opacity: 0, y: -4, filter: "blur(6px)" }}
                transition={BLUR_SWAP_TRANSITION}
                className="h-5 truncate text-[13px] leading-5 text-muted-foreground tabular-nums"
              >
                <strong className="font-medium text-foreground">
                  {hoveredMonth.fullLabel}
                </strong>{" "}
                ·{" "}
                {hoveredMonth.planned === 0
                  ? `${formatEuro(hoveredMonth.invested)} investis`
                  : hoveredMonth.invested >= hoveredMonth.planned
                    ? "Objectif atteint à 100 %"
                    : `${formatEuro(hoveredMonth.planned - hoveredMonth.invested)} non investis`}
              </motion.p>
            ) : (
              <motion.p
                key="default-dca"
                initial={{ opacity: 0, y: 4, filter: "blur(6px)" }}
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                exit={{ opacity: 0, y: -4, filter: "blur(6px)" }}
                transition={BLUR_SWAP_TRANSITION}
                className="h-5 truncate text-[13px] leading-5 text-muted-foreground tabular-nums"
              >
                {plannedTarget === 0
                  ? dca.invested > 0
                    ? `${formatEuro(dca.invested)} investis · Aucun objectif fixé`
                    : "Définissez un objectif mensuel dans les paramètres"
                  : isComplete
                    ? `Versement de ${dca.monthLabel.toLowerCase()} complet`
                    : `Reste ${formatEuro(remaining)} à investir ce mois-ci`}
              </motion.p>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Main horizontal DCA progress bar with diagonal hatch for remaining amount */}
      <div className="space-y-2">
        <div
          role="progressbar"
          aria-valuenow={progressPct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Progression du DCA mensuel"
          className="relative flex h-[16px] w-full items-center overflow-hidden rounded-[5px]"
        >
          <div
            aria-hidden="true"
            className="bg-diagonal-hatch pointer-events-none absolute inset-0 rounded-[5px]"
          />
          {hasGoal && progressPct > 0 && (
            <motion.div
              key={data.key}
              initial={entry ? { scaleX: 0 } : false}
              animate={{ scaleX: 1 }}
              transition={CHART_TRANSITION}
              style={{ width: `${progressPct}%` }}
              className={`relative z-10 h-full origin-left rounded-[5px] transition-[width] duration-[450ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                isComplete ? "bg-positive" : "bg-brand-blue"
              }`}
            />
          )}
        </div>

        <div className="flex items-center justify-between text-[12px] text-subtle tabular-nums">
          <span>
            Réalisé{" "}
            <strong className="font-medium text-text-soft">
              {formatEuro(dca.invested)}
            </strong>
            {(dca.oneOffInvested ?? 0) > 0 && (
              <>
                {" · "}Ponctuel{" "}
                <strong className="font-medium text-text-soft">
                  {formatEuro(dca.oneOffInvested ?? 0)}
                </strong>
              </>
            )}
          </span>
          <span>
            Restant{" "}
            <strong className="font-medium text-text-soft">
              {formatEuro(remaining)}
            </strong>
          </span>
        </div>
      </div>

      {/* Compact 5-month DCA history */}
      <div className="space-y-2 pt-1">
        <div className="flex items-center justify-between text-[12px] text-subtle">
          <span>Historique des derniers mois</span>
          <span className="tabular-nums">
            {hasGoal ? `Cible ${formatEuro(plannedTarget)}` : "Cible non définie"}
          </span>
        </div>

        {historyItems.length === 0 ? (
          <div className="flex h-12 items-center justify-center rounded-[8px] border border-dashed border-line text-[12px] text-subtle">
            Aucun historique DCA disponible.
          </div>
        ) : (
        <div
          className="grid gap-2.5"
          style={{
            gridTemplateColumns: `repeat(${Math.max(historyItems.length, 1)}, minmax(0, 1fr))`,
          }}
        >
          {historyItems.map((item, idx) => {
            const hasItemGoal = item.planned > 0;
            const pct = hasItemGoal
              ? Math.min(100, Math.round((item.invested / item.planned) * 100))
              : maxHistoryInvested > 0 && item.invested > 0
                ? Math.round((item.invested / maxHistoryInvested) * 55)
                : 0;
            const itemComplete = hasItemGoal && item.invested >= item.planned;
            const barHeightPct =
              item.invested > 0 ? Math.max(hasItemGoal ? 16 : 12, pct) : 0;
            const isHovered = hoveredMonthIdx === idx;
            const isCurrent = idx === historyItems.length - 1;

            return (
              <div
                key={item.month}
                onMouseEnter={() => setHoveredMonthIdx(idx)}
                className="flex cursor-pointer flex-col items-center gap-1.5"
              >
                <div className="relative flex h-12 w-full items-end overflow-hidden rounded-[5px]">
                  <div
                    aria-hidden="true"
                    className="bg-diagonal-hatch pointer-events-none absolute inset-0 rounded-[5px]"
                  />
                  {barHeightPct > 0 && (
                    <motion.div
                      key={`${data.key}-${item.month}`}
                      initial={entry ? { height: "0%" } : false}
                      animate={{ height: `${barHeightPct}%` }}
                      transition={CHART_TRANSITION}
                      className={`relative z-10 w-full rounded-[5px] transition-[filter,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        isHovered
                          ? "brightness-115"
                          : hoveredMonthIdx !== null
                            ? "opacity-65"
                            : ""
                      } ${
                        !hasItemGoal
                          ? "bg-brand-blue/55"
                          : itemComplete
                            ? "bg-positive"
                            : "bg-brand-blue"
                      }`}
                    />
                  )}
                </div>
                <span
                  className={`text-[12px] tabular-nums transition-colors duration-150 ${
                    isHovered || isCurrent
                      ? "font-medium text-foreground"
                      : "text-subtle"
                  }`}
                >
                  {item.month}
                </span>
              </div>
            );
          })}
        </div>
        )}
        </div>
      </div>
    </article>
  );
}
