"use client";

import { useEffect } from "react";
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "framer-motion";
import { formatEuro } from "@/lib/format";
import { CHART_EASE } from "@/lib/chartMotion";

/** Durée du défilement : assez court pour ne jamais faire attendre la lecture du montant. */
const ROLL_DURATION_S = 0.45;

/**
 * Montant qui défile vers sa nouvelle valeur (changement de période, synchro, cours) au lieu
 * de changer d'un coup. Rien au premier affichage : le montant est là tout de suite.
 * Le texte est mis à jour par Framer Motion, sans rendu React à chaque image.
 */
export function AnimatedEuro({
  value,
  decimals = 0,
  signed = false,
}: {
  value: number;
  decimals?: number;
  signed?: boolean;
}) {
  const safeValue = Number.isFinite(value) ? value : 0;
  const amount = useMotionValue(safeValue);
  const text = useTransform(amount, (v) => formatEuro(v, { decimals, signed }));
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (reduceMotion) {
      amount.set(safeValue);
      return;
    }
    const controls = animate(amount, safeValue, { duration: ROLL_DURATION_S, ease: CHART_EASE });
    return () => controls.stop();
  }, [amount, safeValue, reduceMotion]);

  return <motion.span className="tabular-nums">{text}</motion.span>;
}
