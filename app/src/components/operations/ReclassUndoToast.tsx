"use client";

import { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useFinance } from "@/components/FinanceProvider";
import { CATEGORIES } from "@/lib/categories";
import { CHART_EASE } from "@/lib/chartMotion";
import { UNDO_WINDOW_MS, formatReclassLabel } from "@/lib/operationUndo";

const noopSubscribe = () => () => {};

/**
 * « 12 opérations classées dans Restaurants · Annuler » après un reclassement, le temps du délai
 * d'annulation. Le fin trait du bas montre honnêtement le temps restant.
 * Au-dessus de la barre d'onglets sur téléphone, en bas au centre ailleurs.
 */
export function ReclassUndoToast() {
  const { lastReclass, undoLastReclass } = useFinance();
  const reduceMotion = useReducedMotion();
  // Le portail n'existe que côté navigateur (rien au rendu serveur ni à l'hydratation).
  const isClient = useSyncExternalStore(noopSubscribe, () => true, () => false);

  if (!isClient) return null;

  return createPortal(
    <AnimatePresence>
      {lastReclass && (
        <motion.div
          key={lastReclass.key}
          role="status"
          initial={{ opacity: 0, y: 8, filter: "blur(4px)" }}
          animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          exit={{ opacity: 0, y: 8, filter: "blur(4px)" }}
          transition={{ duration: reduceMotion ? 0 : 0.2, ease: CHART_EASE }}
          className="fixed inset-x-0 bottom-[calc(56px+env(safe-area-inset-bottom)+12px)] z-50 mx-auto flex w-max max-w-[calc(100vw-32px)] items-center gap-3 overflow-hidden rounded-[12px] border border-track bg-field/95 py-2 pl-3.5 pr-2 shadow-[0_24px_48px_-12px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-2xl md:bottom-6"
        >
          <span className="min-w-0 truncate text-[13px] text-foreground tabular-nums">
            {formatReclassLabel(lastReclass.count, CATEGORIES[lastReclass.categoryKey].label)}
          </span>
          <button
            type="button"
            onClick={undoLastReclass}
            className="shrink-0 cursor-pointer rounded-[8px] bg-control px-2.5 py-1.5 text-[12px] font-medium text-foreground transition-colors duration-200 ease-out hover:bg-control-hover active:scale-[0.98]"
          >
            Annuler
          </button>
          {!reduceMotion && (
            <motion.span
              aria-hidden="true"
              initial={{ scaleX: 1 }}
              animate={{ scaleX: 0 }}
              transition={{ duration: UNDO_WINDOW_MS / 1000, ease: "linear" }}
              style={{ transformOrigin: "left" }}
              className="absolute inset-x-0 bottom-0 h-[2px] bg-track"
            />
          )}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
