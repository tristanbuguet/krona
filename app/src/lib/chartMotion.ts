export const CHART_EASE = [0.22, 1, 0.36, 1] as const;
export const CHART_EASE_CSS = "cubic-bezier(0.22, 1, 0.36, 1)";
export const CHART_DURATION = 0.45;
export const CHART_DURATION_MS = 450;

export const CHART_TRANSITION = {
  duration: CHART_DURATION,
  ease: CHART_EASE,
} as const;

export const POPOVER_TRANSITION = {
  duration: 0.18,
  ease: CHART_EASE,
} as const;

export type PopoverPlacement = "top" | "bottom";

/**
 * Entrée et sortie d'un menu flottant : il sort de son bouton et y rentre par le même chemin.
 * Sous le bouton, il descend un peu en apparaissant ; au-dessus, il monte.
 */
export function popoverMotion(placement: PopoverPlacement = "bottom") {
  const y = placement === "top" ? 6 : -6;
  return {
    initial: { opacity: 0, y, scale: 0.96, filter: "blur(4px)" },
    animate: { opacity: 1, y: 0, scale: 1, filter: "blur(0px)" },
    exit: { opacity: 0, y, scale: 0.96, filter: "blur(4px)" },
    transition: POPOVER_TRANSITION,
  } as const;
}

export const POPOVER_MOTION = popoverMotion("bottom");

/**
 * Origine du grossissement d'un menu flottant : le centre de son bouton (originX, en px depuis
 * le bord gauche du menu), sur le bord du menu qui touche le bouton.
 */
export function anchoredOrigin(originX: number, placement: PopoverPlacement = "bottom") {
  return `${Math.round(originX)}px ${placement === "top" ? "100%" : "0%"}`;
}

/** Centre horizontal du bouton, ramené dans la largeur du menu. */
export function triggerCenterX(triggerLeft: number, triggerWidth: number, menuLeft: number, menuWidth: number) {
  return Math.min(Math.max(triggerLeft + triggerWidth / 2 - menuLeft, 0), menuWidth);
}

/**
 * Durée et courbe du fondu flou : assez longues pour qu'on voie le flou se dissiper.
 * Départ rapide, arrivée douce (ease-out cubique, moins abrupte que CHART_EASE).
 */
export const BLUR_SWAP_TRANSITION = {
  duration: 0.34,
  ease: [0.33, 1, 0.68, 1],
} as const;

/**
 * Fondu flou : ce qui part se floute en s'effaçant, ce qui arrive se précise en apparaissant.
 * Pour deux contenus qui se remplacent au même endroit (valeur au survol, libellé d'un bouton,
 * icône d'état), dans un `<AnimatePresence mode="popLayout" initial={false}>`.
 */
export const BLUR_SWAP = {
  initial: { opacity: 0, y: 5, filter: "blur(6px)" },
  animate: { opacity: 1, y: 0, filter: "blur(0px)" },
  exit: { opacity: 0, y: -5, filter: "blur(6px)" },
  transition: BLUR_SWAP_TRANSITION,
} as const;

/** Même fondu flou, sur place : pour une icône qui en remplace une autre. */
export const BLUR_SWAP_ICON = {
  initial: { opacity: 0, scale: 0.6, filter: "blur(4px)" },
  animate: { opacity: 1, scale: 1, filter: "blur(0px)" },
  exit: { opacity: 0, scale: 0.6, filter: "blur(4px)" },
  transition: BLUR_SWAP_TRANSITION,
} as const;

/**
 * Left-to-right clip reveal using consistent `%` units so Framer Motion
 * interpolates smoothly without clipping stroke caps or endpoint halo dots.
 */
export const CHART_SWEEP_CLIP = {
  initial: { clipPath: "inset(-25% 100% -25% -5%)" },
  animate: { clipPath: "inset(-25% -5% -25% -5%)" },
  transition: CHART_TRANSITION,
} as const;
