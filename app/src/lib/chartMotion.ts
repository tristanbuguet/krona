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

export const POPOVER_MOTION = {
  initial: { opacity: 0, y: -6, scale: 0.96 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, y: -6, scale: 0.96 },
  transition: POPOVER_TRANSITION,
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
