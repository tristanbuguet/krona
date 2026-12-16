"use client";

import { POPOVER_MOTION } from "@/lib/chartMotion";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown } from "lucide-react";
import { FloatingCoords, computeAnchoredRect } from "./orderForm";

interface KronaDropdownProps<T extends string> {
  label: string;
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  isOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
  onChange: (value: T) => void;
}

export function KronaDropdown<T extends string>({
  label,
  options,
  value,
  isOpen,
  onToggle,
  onClose,
  onChange,
}: KronaDropdownProps<T>) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<FloatingCoords | null>(null);

  const selectedLabel =
    options.find((opt) => opt.value === value)?.label ?? value;

  const updateCoords = useCallback(() => {
    if (!triggerRef.current) return;
    const estH = Math.min(240, options.length * 36 + 10);
    const triggerW = triggerRef.current.getBoundingClientRect().width;
    setCoords(computeAnchoredRect(triggerRef.current, Math.max(triggerW, 184), estH));
  }, [options.length]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    updateCoords();
    window.addEventListener("resize", updateCoords);
    return () => window.removeEventListener("resize", updateCoords);
  }, [isOpen, updateCoords]);

  useEffect(() => {
    if (!isOpen) return;

    function handleOutside(event: MouseEvent | TouchEvent) {
      const target = event.target as Node | null;
      if (
        target &&
        !triggerRef.current?.contains(target) &&
        !menuRef.current?.contains(target)
      ) {
        onClose();
      }
    }

    function handleEscape(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") {
        event.stopImmediatePropagation();
        onClose();
      }
    }

    const timer = window.setTimeout(() => {
      document.addEventListener("mousedown", handleOutside);
      document.addEventListener("touchstart", handleOutside);
      document.addEventListener("keydown", handleEscape, true);
    }, 10);

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("touchstart", handleOutside);
      document.removeEventListener("keydown", handleEscape, true);
    };
  }, [isOpen, onClose]);

  return (
    <div className="space-y-1">
      <span className="block text-[11.5px] text-subtle">{label}</span>
      <button
        ref={triggerRef}
        type="button"
        onClick={onToggle}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={label}
        className="flex h-[36px] w-full items-center justify-between gap-2 rounded-[8px] border border-line bg-surface px-3 text-[13px] font-medium text-foreground transition-colors duration-150 hover:border-[#3c3c42] focus:border-[#4b4b52] focus:outline-none active:scale-[0.98] cursor-pointer"
      >
        <span className="whitespace-nowrap">{selectedLabel}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-muted-foreground stroke-[1.75] transition-transform duration-200 ${
            isOpen ? "rotate-180" : ""
          }`}
        />
      </button>

      <AnimatePresence>
        {isOpen && coords && (
          <motion.div
            ref={menuRef}
            role="listbox"
            aria-label={label}
            {...POPOVER_MOTION}
            style={{
              position: "fixed",
              top: coords.top,
              left: coords.left,
              width: coords.width,
              transformOrigin: coords.placement === "top" ? "bottom left" : "top left",
            }}
            className="z-[70] rounded-[10px] border border-line bg-surface-raised p-1 shadow-[0_20px_44px_-10px_rgba(0,0,0,0.8)]"
          >
            {options.map((opt) => {
              const isSelected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    onChange(opt.value);
                    onClose();
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-[7px] px-3 py-2 text-left text-[13px] transition-colors duration-150 cursor-pointer ${
                    isSelected
                      ? "bg-control-hover font-medium text-foreground"
                      : "text-muted-foreground hover:bg-[#1f1f24] hover:text-foreground"
                  }`}
                >
                  <span className="truncate">{opt.label}</span>
                  {isSelected && (
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-positive" />
                  )}
                </button>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
