"use client";

import { useId } from "react";
import { motion } from "framer-motion";
import { CHART_EASE } from "@/lib/chartMotion";

export interface SegmentedOption<T extends string> {
  key: T;
  label: string;
}

interface SegmentedControlProps<T extends string> {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  role?: "group" | "tablist";
  fullWidth?: boolean;
  variant?: "default" | "inset" | "surface";
  className?: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  role = "group",
  fullWidth = false,
  variant = "default",
  className = "",
}: SegmentedControlProps<T>) {
  const instanceId = useId();
  const activeIndex = options.findIndex((opt) => opt.key === value);
  const surfaceClasses =
    variant === "inset"
      ? "bg-surface"
      : variant === "surface"
        ? "bg-[#1b1b1e]"
        : "border border-line bg-[#1b1b1e]";

  return (
    <div
      role={role}
      aria-label={ariaLabel}
      className={`${
        fullWidth ? "grid w-full" : "inline-flex items-center"
      } rounded-[8px] ${surfaceClasses} p-[3px] ${className}`}
      style={
        fullWidth
          ? { gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }
          : undefined
      }
    >
      {options.map((opt, idx) => {
        const isActive = opt.key === value;
        const showDivider =
          idx > 0 && idx !== activeIndex && idx - 1 !== activeIndex;

        return (
          <button
            key={opt.key}
            type="button"
            role={role === "tablist" ? "tab" : undefined}
            aria-selected={role === "tablist" ? isActive : undefined}
            aria-pressed={role === "group" ? isActive : undefined}
            onClick={() => onChange(opt.key)}
            className={`relative flex items-center justify-center rounded-[5px] px-2.5 py-1 text-[12px] font-medium transition-colors duration-200 cursor-pointer select-none ${
              isActive
                ? "text-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {idx > 0 && (
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute left-0 top-1/2 h-3 w-px -translate-y-1/2 bg-white/[0.08] transition-opacity duration-150 ${
                  showDivider ? "opacity-100" : "opacity-0"
                }`}
              />
            )}

            {isActive && (
              <motion.span
                layoutId={`segmented-thumb-${instanceId}`}
                transition={{ duration: 0.22, ease: CHART_EASE }}
                aria-hidden="true"
                className="absolute inset-0 rounded-[5px] bg-[#2e2e34]"
              />
            )}

            <span className="relative z-10 whitespace-nowrap">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
