"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { motion } from "framer-motion";
import { useChartTransition } from "@/components/ui/EntryAnimation";
import { nearestIndex } from "@/lib/chartScrub";
import { PALETTE } from "@/lib/palette";

/**
 * Briques communes des courbes de Krona, sur le modèle de Trade Republic : un curseur qu'on
 * promène à la souris ou au doigt, la partie de la courbe après le curseur grisée et un point
 * lumineux. Pas d'étiquette au-dessus : la date se lit sur l'axe et dans le chiffre de la carte. Chaque carte garde ses données et ses couleurs.
 */

/** Gris de la partie de courbe située après le curseur. */
export const CHART_DIM_COLOR = PALETTE.track;
export const CHART_LABEL_COLOR = PALETTE.subtle;
export const CHART_GRID_COLOR = "#2a2a2e";

/**
 * Largeur réelle d'un conteneur de graphique : le viewBox suit l'écran, pour que les textes
 * des axes gardent leur taille sur téléphone au lieu d'être réduits avec le dessin.
 */
export function useChartWidth<T extends HTMLElement = HTMLDivElement>(fallback = 620) {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const next = Math.round(el.getBoundingClientRect().width);
      if (next > 0) setWidth(next);
    };
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
}

/**
 * Suit la position du pointeur sur une zone de survol SVG et renvoie l'index du point le plus
 * proche. `xs` : abscisses des points dans le repère du viewBox, `viewBoxWidth` : sa largeur.
 */
export function useChartScrub(xs: readonly number[], viewBoxWidth: number) {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  const track = useCallback(
    (e: ReactPointerEvent<SVGElement>) => {
      const target = e.currentTarget;
      const svg = target instanceof SVGSVGElement ? target : target.ownerSVGElement;
      if (!svg || xs.length === 0) return;
      const rect = svg.getBoundingClientRect();
      if (rect.width <= 0) return;
      const x = ((e.clientX - rect.left) / rect.width) * viewBoxWidth;
      const idx = nearestIndex(xs, x);
      setActiveIdx((prev) => (prev === idx ? prev : idx));
    },
    [xs, viewBoxWidth]
  );
  const clear = useCallback(() => setActiveIdx(null), []);

  // Index ramené dans la série courante (elle peut changer pendant le survol).
  const safeIdx = activeIdx !== null && activeIdx < xs.length ? activeIdx : null;

  return {
    activeIdx: safeIdx,
    setActiveIdx,
    clear,
    /** À poser sur le <rect> transparent qui couvre la zone tracée. */
    bind: {
      onPointerMove: track,
      onPointerDown: track,
      onPointerLeave: clear,
      onPointerCancel: clear,
      style: { touchAction: "pan-y" as const },
    },
  };
}

interface SplitPathProps {
  d: string;
  /** Abscisse du curseur : à gauche la courbe en couleur, à droite en gris. `null` = tout en couleur. */
  cursorX: number | null;
  /** Bornes du dessin, pour les zones de découpe. */
  width: number;
  height: number;
  stroke?: string;
  fill?: string;
  strokeWidth?: number;
  strokeOpacity?: number;
  dashArray?: string;
  /** Couleur de la partie après le curseur ; `transparent` pour la masquer (aires). */
  dimColor?: string;
  /** Passe d'un tracé à l'autre en douceur (même nombre de points requis, voir resampleByX). */
  morph?: boolean;
  /** Épaisseur constante quand le SVG est étiré (preserveAspectRatio="none"). */
  nonScalingStroke?: boolean;
}

/** Courbe (ou aire) coupée au curseur : couleur avant, gris après. */
export function SplitPath({
  d,
  cursorX,
  width,
  height,
  stroke,
  fill,
  strokeWidth = 2.25,
  strokeOpacity = 1,
  dashArray,
  dimColor = CHART_DIM_COLOR,
  morph = false,
  nonScalingStroke = false,
}: SplitPathProps) {
  const chartTransition = useChartTransition();
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const splitX = cursorX ?? width + 20;
  const isArea = Boolean(fill) && !stroke;

  const shared = {
    fill: isArea ? undefined : "none",
    strokeWidth: isArea ? undefined : strokeWidth,
    strokeDasharray: dashArray,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    vectorEffect: nonScalingStroke ? ("non-scaling-stroke" as const) : undefined,
  };
  const renderPath = (color: string, opacity: number) =>
    morph ? (
      <motion.path
        initial={false}
        animate={{ d }}
        transition={chartTransition}
        {...shared}
        {...(isArea ? { fill: color } : { stroke: color, strokeOpacity: opacity })}
      />
    ) : (
      <path
        d={d}
        {...shared}
        {...(isArea ? { fill: color } : { stroke: color, strokeOpacity: opacity })}
      />
    );

  if (!d) return null;
  return (
    <g pointerEvents="none">
      <defs>
        <clipPath id={`${id}-before`}>
          <rect x={-20} y={-20} width={Math.max(splitX + 20, 0)} height={height + 40} />
        </clipPath>
        <clipPath id={`${id}-after`}>
          <rect x={splitX} y={-20} width={Math.max(width + 20 - splitX, 0)} height={height + 40} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}-before)`}>{renderPath((isArea ? fill : stroke) ?? PALETTE.foreground, strokeOpacity)}</g>
      {dimColor !== "transparent" && (
        <g clipPath={`url(#${id}-after)`}>{renderPath(dimColor, 1)}</g>
      )}
    </g>
  );
}

/** Point lumineux du curseur : halo de la couleur de la courbe, cœur clair. */
export function ChartCursorDot({
  x,
  y,
  color,
  size = "md",
}: {
  x: number;
  y: number;
  color: string;
  size?: "sm" | "md";
}) {
  const halo = size === "sm" ? 5 : 7;
  const core = size === "sm" ? 2.75 : 3.75;
  return (
    <g pointerEvents="none">
      <circle cx={x} cy={y} r={halo} fill={color} fillOpacity={0.28} />
      <circle cx={x} cy={y} r={core} fill={PALETTE.foreground} stroke={PALETTE.surface} strokeWidth={1.5} />
    </g>
  );
}

/** Ligne de référence horizontale en pointillés ronds (ouverture, niveau initial, plafond). */
export function ChartReferenceLine({
  y,
  x1,
  x2,
  opacity = 0.28,
}: {
  y: number;
  x1: number;
  x2: number;
  opacity?: number;
}) {
  return (
    <line
      x1={x1}
      y1={y}
      x2={x2}
      y2={y}
      stroke={`rgba(255,255,255,${opacity})`}
      strokeDasharray="0.1 5.5"
      strokeLinecap="round"
      strokeWidth="1.5"
      pointerEvents="none"
    />
  );
}

/** Graduations horizontales en pointillés ronds et libellés de l'axe des y. */
export function ChartYGrid({
  ticks,
  labels,
  yOf,
  x1,
  x2,
}: {
  ticks: readonly number[];
  labels: readonly string[];
  yOf: (v: number) => number;
  x1: number;
  x2: number;
}) {
  return (
    <g pointerEvents="none">
      {ticks.map((tick, idx) => {
        const y = yOf(tick);
        return (
          <g key={tick}>
            <line
              x1={x1}
              y1={y}
              x2={x2}
              y2={y}
              stroke={CHART_GRID_COLOR}
              strokeDasharray="0.1 6"
              strokeLinecap="round"
              strokeWidth="1.5"
            />
            <text
              x={x1 - 8}
              y={y + 3.5}
              textAnchor="end"
              fill={CHART_LABEL_COLOR}
              fontSize="10.5"
              className="tabular-nums"
            >
              {labels[idx]}
            </text>
          </g>
        );
      })}
    </g>
  );
}
