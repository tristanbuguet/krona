"use client";

import { useId } from "react";
import { motion } from "framer-motion";
import { Modal, MODAL_SECTION_CLASS, MODAL_SECTION_DIVIDER_CLASS } from "@/components/ui/Modal";
import { CloseButton } from "@/components/ui/CloseButton";
import { formatEuro } from "@/lib/format";
import { CHART_TRANSITION } from "@/lib/chartMotion";
import { LIQUIDITY_TIER_META, type LiquidityBreakdown } from "@/lib/liquidity";

interface LiquidityDetailModalProps {
  open: boolean;
  onClose: () => void;
  liquidity: LiquidityBreakdown;
  monthLabel: string;
}

/** Détail du patrimoine net : disponible, mobilisable, bloqué, compte par compte. */
export function LiquidityDetailModal({ open, onClose, liquidity, monthLabel }: LiquidityDetailModalProps) {
  const titleId = useId();
  const visibleTiers = liquidity.tiers.filter((t) => t.amount !== 0);

  return (
    <Modal open={open} onClose={onClose} ariaLabelledBy={titleId} maxWidthClassName="max-w-md">
      <div className="flex flex-col gap-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <h2 id={titleId} className="text-[17px] font-semibold tracking-tight text-foreground">
              Disponible ou bloqué
            </h2>
            <p className="truncate text-[13px] text-muted-foreground tabular-nums">
              Patrimoine net · {formatEuro(liquidity.total)} · {monthLabel}
            </p>
          </div>
          <CloseButton onClick={onClose} />
        </div>

        {/* Barre de répartition */}
        <div className="flex h-2 w-full gap-[3px] overflow-hidden rounded-full" aria-hidden="true">
          {liquidity.tiers
            .filter((t) => t.sharePct > 0)
            .map((t) => (
              <motion.span
                key={t.tier}
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={CHART_TRANSITION}
                style={{ width: `${t.sharePct}%`, backgroundColor: LIQUIDITY_TIER_META[t.tier].color }}
                className="h-full origin-left rounded-full"
              />
            ))}
        </div>

        <div className="flex flex-col gap-4">
          {visibleTiers.map((tier) => {
            const meta = LIQUIDITY_TIER_META[tier.tier];
            const lines = liquidity.lines.filter((l) => l.tier === tier.tier);
            return (
              <section
                key={tier.tier}
                aria-label={meta.label}
                className={`${MODAL_SECTION_CLASS} ${MODAL_SECTION_DIVIDER_CLASS}`}
              >
                <div className="px-3.5 py-3">
                <div className="flex items-baseline justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: meta.color }}
                    />
                    <h3 className="text-[14px] font-medium text-foreground">{meta.label}</h3>
                  </div>
                  <p className="shrink-0 text-[14px] font-medium text-foreground tabular-nums">
                    {formatEuro(tier.amount)}
                    <span className="ml-1.5 text-[12px] font-normal text-subtle">{tier.sharePct} %</span>
                  </p>
                </div>
                <p className="mt-0.5 text-[12px] text-subtle">{meta.hint}</p>
                </div>
                <ul className="flex flex-col gap-0.5 p-1.5">
                  {lines.map((line) => (
                    <li
                      key={line.id}
                      className="flex items-center justify-between gap-3 rounded-[8px] px-2.5 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-[14px] text-foreground">{line.label}</p>
                        <p className="truncate text-[12px] text-subtle">{line.note}</p>
                      </div>
                      <p
                        className={`shrink-0 text-[14px] tabular-nums ${
                          line.amount < 0 ? "text-negative" : "text-text-soft"
                        }`}
                      >
                        {formatEuro(line.amount)}
                      </p>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
          {visibleTiers.length === 0 && (
            <p className={`${MODAL_SECTION_CLASS} px-4 py-6 text-center text-[13px] text-subtle`}>
              Aucun compte ni placement pour l&apos;instant.
            </p>
          )}
        </div>
      </div>
    </Modal>
  );
}
