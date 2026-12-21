"use client";

import { ReactNode, useEffect } from "react";
import { AnimatePresence, motion, useDragControls } from "framer-motion";
import { CHART_EASE } from "@/lib/chartMotion";
import { useIsPhone } from "./useIsPhone";

export const MODAL_BACKDROP_CLASS =
  "bg-black/28 backdrop-blur-[3px]";

export const MODAL_SURFACE_CLASS =
  "rounded-[18px] border border-line bg-surface-raised shadow-[0_24px_48px_-12px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.05)]";

/** Feuille du bas (téléphone) : bord supérieur arrondi, même matière que les fenêtres. */
export const SHEET_SURFACE_CLASS =
  "rounded-t-[18px] border-t border-line bg-surface-raised shadow-[0_-24px_48px_-12px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.05)]";

/**
 * Section encadrée d'une fenêtre (paramètres, ordre, détails) : un bloc par sujet, fin contour,
 * lignes séparées par MODAL_SECTION_DIVIDER_CLASS. C'est la seule sous-carte qui garde une bordure.
 */
export const MODAL_SECTION_CLASS = "rounded-[12px] border border-line bg-field overflow-hidden";
export const MODAL_SECTION_DIVIDER_CLASS = "divide-y divide-white/[0.06]";

/** Champ de saisie d'une fenêtre : fond de contrôle, bordure seulement au focus. */
export const MODAL_INPUT_CLASS =
  "rounded-[8px] border border-transparent bg-control px-3 py-1.5 text-[13px] text-foreground placeholder:text-faint focus:border-line-strong focus:outline-none";

export const MODAL_BUTTON_SECONDARY_CLASS =
  "rounded-[8px] bg-control px-3.5 py-2 text-[13px] font-medium text-foreground transition-colors duration-150 hover:bg-control-hover active:scale-[0.98] disabled:opacity-40 cursor-pointer";

export const MODAL_BUTTON_PRIMARY_CLASS =
  "rounded-[8px] bg-foreground px-4 py-2 text-[13px] font-medium text-background transition-opacity duration-150 hover:opacity-90 active:scale-[0.98] disabled:opacity-40 cursor-pointer";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  ariaLabelledBy?: string;
  maxWidthClassName?: string;
  children: ReactNode;
}

/** Distance (px) ou vitesse (px/s) vers le bas au-delà de laquelle la feuille se ferme. */
const SHEET_DISMISS_OFFSET = 110;
const SHEET_DISMISS_VELOCITY = 600;

/**
 * Fenêtre de Krona. Sur ordinateur et tablette : centrée sur l'écran. Sur téléphone : feuille
 * qui monte du bas de l'écran, pleine largeur, qu'on ferme en la tirant vers le bas par sa
 * poignée, en touchant le fond ou avec le bouton de fermeture.
 */
export function Modal({
  open,
  onClose,
  ariaLabelledBy,
  maxWidthClassName = "max-w-lg",
  children,
}: ModalProps) {
  const isPhone = useIsPhone();
  const dragControls = useDragControls();

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: isPhone ? 0.24 : 0.18, ease: CHART_EASE }}
          onClick={onClose}
          className={`fixed inset-0 z-50 flex ${
            isPhone ? "items-end" : "items-center justify-center p-4"
          } ${MODAL_BACKDROP_CLASS}`}
        >
          {isPhone ? (
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby={ariaLabelledBy}
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ duration: 0.34, ease: CHART_EASE }}
              drag="y"
              dragControls={dragControls}
              dragListener={false}
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={{ top: 0, bottom: 0.9 }}
              onDragEnd={(_, info) => {
                if (
                  info.offset.y > SHEET_DISMISS_OFFSET ||
                  info.velocity.y > SHEET_DISMISS_VELOCITY
                ) {
                  onClose();
                }
              }}
              onClick={(e) => e.stopPropagation()}
              className={`flex max-h-[calc(var(--app-height,100dvh)-env(safe-area-inset-top)-16px)] w-full flex-col ${SHEET_SURFACE_CLASS}`}
            >
              {/* Poignée : on tire la feuille vers le bas pour la fermer */}
              <div
                onPointerDown={(e) => dragControls.start(e)}
                className="flex shrink-0 cursor-grab touch-none justify-center pt-2.5 pb-3"
              >
                <span aria-hidden="true" className="h-1 w-9 rounded-full bg-track" />
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-[max(calc(env(safe-area-inset-bottom)-var(--app-bottom-gap,0px)),20px)] no-scrollbar">
                {children}
              </div>
            </motion.div>
          ) : (
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby={ariaLabelledBy}
              initial={{ opacity: 0, scale: 0.97, y: 6, filter: "blur(6px)" }}
              animate={{ opacity: 1, scale: 1, y: 0, filter: "blur(0px)" }}
              exit={{ opacity: 0, scale: 0.97, y: 6, filter: "blur(6px)" }}
              transition={{ duration: 0.2, ease: CHART_EASE }}
              onClick={(e) => e.stopPropagation()}
              className={`w-full ${maxWidthClassName} p-6 ${MODAL_SURFACE_CLASS}`}
            >
              {children}
            </motion.div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
