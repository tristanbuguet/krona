"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
  type AnimationPlaybackControls,
} from "framer-motion";
import { CHART_EASE } from "@/lib/chartMotion";

/** Durée de l'appui (ms) avant que l'action parte. */
const HOLD_MS = 1000;
/** En dessous, l'appui compte comme un simple clic : on rappelle qu'il faut maintenir. */
const TAP_MS = 220;

type Tone = "danger" | "neutral";

const FILL_CLASS: Record<Tone, string> = {
  danger: "bg-negative/25",
  neutral: "bg-foreground/10",
};

/**
 * Bouton d'action sensible : il faut le maintenir enfoncé. Un remplissage part de la gauche
 * pendant l'appui ; relâché trop tôt, il se vide. Un clic bref affiche « Maintenir pour… ».
 * Au clavier, Espace ou Entrée maintenus font de même.
 */
export function HoldToConfirmButton({
  onConfirm,
  children,
  hint = "Maintenir pour confirmer",
  tone = "danger",
  className = "",
  disabled = false,
  holdMs = HOLD_MS,
  ariaLabel,
}: {
  onConfirm: () => void;
  children: ReactNode;
  /** Texte affiché après un clic trop bref. `null` pour les boutons en icône seule. */
  hint?: string | null;
  tone?: Tone;
  className?: string;
  disabled?: boolean;
  holdMs?: number;
  ariaLabel?: string;
}) {
  const reduceMotion = useReducedMotion();
  const progress = useMotionValue(0);
  const controls = useRef<AnimationPlaybackControls | null>(null);
  const pressedAt = useRef(0);
  const holding = useRef(false);
  const confirmTimer = useRef<number | undefined>(undefined);
  const [showHint, setShowHint] = useState(false);
  // Bouton en icône seule : un clic bref fait frémir l'icône au lieu d'afficher un texte.
  const [nudge, setNudge] = useState(0);
  // Le remplissage est découpé (et non étiré) pour garder les coins arrondis du bouton.
  const clipPath = useTransform(progress, (p) => `inset(0 ${(1 - p) * 100}% 0 0)`);

  useEffect(() => {
    if (!showHint) return;
    const timer = window.setTimeout(() => setShowHint(false), 1400);
    return () => window.clearTimeout(timer);
  }, [showHint]);

  useEffect(
    () => () => {
      controls.current?.stop();
      window.clearTimeout(confirmTimer.current);
    },
    []
  );

  function start() {
    if (disabled || holding.current) return;
    holding.current = true;
    pressedAt.current = performance.now();
    setShowHint(false);
    // Chaque appui repart de zéro : des clics rapides ne s'additionnent jamais.
    controls.current?.stop();
    progress.set(0);
    controls.current = animate(progress, 1, { duration: holdMs / 1000, ease: "linear" });
    // La confirmation dépend d'un minuteur propre à cet appui, pas de l'animation : seul un
    // appui unique, tenu sans interruption pendant toute la durée, déclenche l'action.
    window.clearTimeout(confirmTimer.current);
    confirmTimer.current = window.setTimeout(() => {
      if (!holding.current) return;
      holding.current = false;
      navigator.vibrate?.(12);
      onConfirm();
      // Le bouton reste plein un court instant, puis se vide.
      controls.current?.stop();
      progress.set(1);
      controls.current = animate(progress, 0, { duration: 0.35, delay: 0.25, ease: CHART_EASE });
    }, holdMs);
  }

  function cancel() {
    if (!holding.current) return;
    holding.current = false;
    window.clearTimeout(confirmTimer.current);
    if (performance.now() - pressedAt.current < TAP_MS) {
      if (hint) setShowHint(true);
      else if (!reduceMotion) setNudge((n) => n + 1);
    }
    controls.current?.stop();
    controls.current = animate(progress, 0, { duration: reduceMotion ? 0 : 0.25, ease: CHART_EASE });
  }

  return (
    <button
      type="button"
      disabled={disabled}
      aria-label={ariaLabel ? `${ariaLabel} (maintenir pour confirmer)` : undefined}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        start();
      }}
      onPointerUp={cancel}
      onPointerCancel={cancel}
      onLostPointerCapture={cancel}
      onKeyDown={(e) => {
        if ((e.key === " " || e.key === "Enter") && !e.repeat) {
          e.preventDefault();
          start();
        }
      }}
      onKeyUp={(e) => {
        if (e.key === " " || e.key === "Enter") cancel();
      }}
      onBlur={cancel}
      onContextMenu={(e) => e.preventDefault()}
      className={`relative isolate touch-none select-none [-webkit-touch-callout:none] ${className}`}
    >
      <motion.span
        aria-hidden
        className={`pointer-events-none absolute inset-0 -z-10 rounded-[inherit] ${FILL_CLASS[tone]}`}
        style={{ clipPath }}
      />
      {showHint && hint ? (
        <motion.span
          key="hint"
          initial={{ opacity: 0, y: 3, filter: "blur(3px)" }}
          animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          transition={{ duration: 0.2, ease: CHART_EASE }}
          className="truncate"
        >
          {hint}
        </motion.span>
      ) : hint ? (
        children
      ) : (
        <motion.span
          key={nudge}
          className="flex items-center justify-center"
          initial={false}
          animate={nudge ? { x: [0, -2, 2, -1.5, 0] } : undefined}
          transition={{ duration: 0.32, ease: CHART_EASE }}
        >
          {children}
        </motion.span>
      )}
      {!ariaLabel && <span className="sr-only"> (maintenir pour confirmer)</span>}
    </button>
  );
}
