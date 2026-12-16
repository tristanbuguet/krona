"use client";

import type { KeyboardEvent } from "react";

interface SliderProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  ariaLabel: string;
  onKeyDown?: (e: KeyboardEvent<HTMLInputElement>) => void;
  className?: string;
}

/**
 * Curseur Krona : piste fine translucide, partie remplie en blanc, pouce blanc 14 px.
 * Repose sur un <input type="range"> natif (clavier et accessibilité gratuits), restylé.
 */
export function Slider({ value, min, max, step = 1, onChange, ariaLabel, onKeyDown, className = "" }: SliderProps) {
  const pct = max > min ? ((value - min) / (max - min)) * 100 : 0;
  return (
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      aria-label={ariaLabel}
      onChange={(e) => onChange(Number(e.target.value))}
      onKeyDown={onKeyDown}
      style={{
        background: `linear-gradient(to right, var(--foreground) 0%, var(--foreground) ${pct}%, rgba(255,255,255,0.08) ${pct}%, rgba(255,255,255,0.08) 100%)`,
      }}
      className={`krona-slider h-1 cursor-pointer appearance-none rounded-full outline-none ${className}`}
    />
  );
}
