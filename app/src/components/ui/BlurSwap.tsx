"use client";

import type { ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { BLUR_SWAP, BLUR_SWAP_ICON, CHART_EASE } from "@/lib/chartMotion";

/**
 * Remplace son contenu par un fondu flou quand `swapKey` change : l'ancien se floute et
 * s'efface, le nouveau se précise. `variant="icon"` reste sur place (icône d'état),
 * `"text"` glisse d'un rien vers le haut (libellé, valeur).
 */
export function BlurSwap({
  swapKey,
  children,
  variant = "text",
  className = "",
}: {
  swapKey: string | number;
  children: ReactNode;
  variant?: "text" | "icon";
  className?: string;
}) {
  const motionProps =
    variant === "icon"
      ? BLUR_SWAP_ICON
      : { ...BLUR_SWAP, transition: { duration: 0.2, ease: CHART_EASE } };

  return (
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.span key={swapKey} {...motionProps} className={`inline-flex ${className}`}>
        {children}
      </motion.span>
    </AnimatePresence>
  );
}
