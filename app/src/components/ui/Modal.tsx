"use client";

import { ReactNode, useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CHART_EASE } from "@/lib/chartMotion";

export const MODAL_BACKDROP_CLASS =
  "bg-black/28 backdrop-blur-[3px]";

export const MODAL_SURFACE_CLASS =
  "rounded-[18px] border border-line bg-surface-raised shadow-[0_24px_48px_-12px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.05)]";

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

export function Modal({
  open,
  onClose,
  ariaLabelledBy,
  maxWidthClassName = "max-w-lg",
  children,
}: ModalProps) {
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
          transition={{ duration: 0.18, ease: CHART_EASE }}
          onClick={onClose}
          className={`fixed inset-0 z-50 flex items-center justify-center p-4 ${MODAL_BACKDROP_CLASS}`}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby={ariaLabelledBy}
            initial={{ opacity: 0, scale: 0.97, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 6 }}
            transition={{ duration: 0.2, ease: CHART_EASE }}
            onClick={(e) => e.stopPropagation()}
            className={`w-full ${maxWidthClassName} p-6 ${MODAL_SURFACE_CLASS}`}
          >
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
