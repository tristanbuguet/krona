"use client";

import { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useFinance } from "@/components/FinanceProvider";
import { CategoryBadgeIcon } from "@/components/home/BrandAndCategoryIcons";
import { useIsPhone } from "@/components/ui/useIsPhone";
import { CATEGORIES } from "@/lib/categories";
import { CHART_EASE } from "@/lib/chartMotion";
import { UNDO_WINDOW_MS, formatReclassLabel } from "@/lib/operationUndo";

const noopSubscribe = () => () => {};

/**
 * Notification après un reclassement, le temps du délai d'annulation : icône de la catégorie,
 * son nom, « 2 opérations classées ». Le fond du bouton Annuler se vide avec le temps
 * restant. Sous la barre du haut : à droite sur ordinateur, sur toute la largeur sur téléphone.
 */
export function ReclassUndoToast() {
  const { lastReclass, undoLastReclass } = useFinance();
  const reduceMotion = useReducedMotion();
  const isPhone = useIsPhone();
  // Le portail n'existe que côté navigateur (rien au rendu serveur ni à l'hydratation).
  const isClient = useSyncExternalStore(noopSubscribe, () => true, () => false);

  if (!isClient) return null;

  const label =
    lastReclass && formatReclassLabel(lastReclass.count, CATEGORIES[lastReclass.categoryKey].label);
  // Elle arrive du bord le plus proche : le haut sur téléphone, la droite ailleurs.
  const away = reduceMotion
    ? { opacity: 0 }
    : { opacity: 0, filter: "blur(4px)", ...(isPhone ? { y: -20 } : { x: 28 }) };

  return createPortal(
    <AnimatePresence>
      {lastReclass && label && (
        <motion.div
          key={lastReclass.key}
          role="status"
          initial={away}
          animate={{ opacity: 1, x: 0, y: 0, filter: "blur(0px)" }}
          exit={{ ...away, transition: { duration: 0.2, ease: CHART_EASE } }}
          transition={{ duration: reduceMotion ? 0.15 : 0.35, ease: CHART_EASE }}
          className="fixed inset-x-4 top-[calc(env(safe-area-inset-top)+68px)] z-50 flex items-center gap-3 rounded-[18px] border border-track bg-control/95 p-2.5 shadow-[0_24px_48px_-12px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-2xl sm:left-auto sm:right-6 sm:w-[340px] md:top-[84px] lg:right-8"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] bg-active">
            <CategoryBadgeIcon categoryKey={lastReclass.categoryKey} />
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="truncate text-[14px] font-medium text-foreground">{label.title}</span>
            <span className="text-[12px] text-muted-foreground tabular-nums">{label.detail}</span>
          </span>
          <button
            type="button"
            onClick={undoLastReclass}
            className="relative h-10 shrink-0 cursor-pointer overflow-hidden rounded-[8px] bg-active px-3.5 text-[13px] font-medium text-foreground transition-colors duration-200 ease-out hover:text-text-soft"
          >
            <motion.span
              aria-hidden="true"
              initial={{ scaleX: 1 }}
              animate={{ scaleX: reduceMotion ? 1 : 0 }}
              transition={{ duration: UNDO_WINDOW_MS / 1000, ease: "linear" }}
              style={{ transformOrigin: "left" }}
              className="absolute inset-0 bg-active-hover"
            />
            <span className="relative">Annuler</span>
          </button>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
