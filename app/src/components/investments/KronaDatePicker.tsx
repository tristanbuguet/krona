"use client";

import { anchoredOrigin, popoverMotion } from "@/lib/chartMotion";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import { WEEKDAY_LABELS, MONTHS_LONG_FR, formatOrderDateLabel, FloatingCoords, computeAnchoredRect } from "./orderForm";

interface KronaDatePickerProps {
  value: string;
  isOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
  onChange: (isoDate: string) => void;
}

export function KronaDatePicker({
  value,
  isOpen,
  onToggle,
  onClose,
  onChange,
}: KronaDatePickerProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<FloatingCoords | null>(null);

  const parsedParts = useMemo(() => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (match) {
      return { year: Number(match[1]), month: Number(match[2]) - 1 };
    }
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  }, [value]);

  const [viewYear, setViewYear] = useState(parsedParts.year);
  const [viewMonth, setViewMonth] = useState(parsedParts.month);

  useEffect(() => {
    if (isOpen) {
      setViewYear(parsedParts.year);
      setViewMonth(parsedParts.month);
    }
  }, [isOpen, parsedParts.year, parsedParts.month]);

  const updateCoords = useCallback(() => {
    if (!triggerRef.current) return;
    setCoords(computeAnchoredRect(triggerRef.current, 260, 290, true));
  }, []);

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
        !popoverRef.current?.contains(target)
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

  const todayIso = useMemo(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }, []);

  const { leadingSlots, daysInMonth, totalCells } = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1).getDay(); // 0=Sun..6=Sat
    const offset = (firstDay + 6) % 7; // Monday-first
    const count = new Date(viewYear, viewMonth + 1, 0).getDate();
    const rows = Math.ceil((offset + count) / 7);
    return {
      leadingSlots: offset,
      daysInMonth: count,
      totalCells: rows * 7,
    };
  }, [viewYear, viewMonth]);

  function shiftMonth(delta: number) {
    const d = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  }

  return (
    <div className="space-y-1">
      <span className="block text-[12px] text-subtle">Date</span>
      <button
        ref={triggerRef}
        type="button"
        onClick={onToggle}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-label="Date de l'opération"
        className="flex h-[36px] w-full items-center justify-between gap-2 rounded-[8px] border border-transparent bg-control px-3 text-[13px] font-medium text-foreground tabular-nums transition-colors duration-150 hover:bg-control-hover focus:border-line-strong focus:outline-none active:scale-[0.98] cursor-pointer"
      >
        <span className="truncate">{formatOrderDateLabel(value)}</span>
        <Calendar className="h-3.5 w-3.5 shrink-0 text-text-soft stroke-[1.75]" />
      </button>

      <AnimatePresence>
        {isOpen && coords && (
          <motion.div
            ref={popoverRef}
            role="dialog"
            aria-label="Sélectionner une date"
            {...popoverMotion(coords.placement)}
            style={{
              position: "fixed",
              top: coords.top,
              left: coords.left,
              width: coords.width,
              transformOrigin: anchoredOrigin(coords.originX, coords.placement),
            }}
            className="z-[70] rounded-[12px] border border-line bg-surface-raised p-3.5 shadow-[0_24px_48px_-12px_rgba(0,0,0,0.8)] select-none"
          >
            {/* Month header */}
            <div className="mb-3 flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold tracking-tight text-foreground">
                {MONTHS_LONG_FR[viewMonth]} {viewYear}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => shiftMonth(-1)}
                  aria-label="Mois précédent"
                  className="flex h-7 w-7 items-center justify-center rounded-[8px] bg-control-hover text-muted-foreground transition-colors duration-150 hover:bg-active hover:text-foreground active:scale-95 cursor-pointer"
                >
                  <ChevronLeft className="h-3.5 w-3.5 stroke-[1.75]" />
                </button>
                <button
                  type="button"
                  onClick={() => shiftMonth(1)}
                  aria-label="Mois suivant"
                  className="flex h-7 w-7 items-center justify-center rounded-[8px] bg-control-hover text-muted-foreground transition-colors duration-150 hover:bg-active hover:text-foreground active:scale-95 cursor-pointer"
                >
                  <ChevronRight className="h-3.5 w-3.5 stroke-[1.75]" />
                </button>
              </div>
            </div>

            {/* Weekday labels */}
            <div className="mb-1.5 grid grid-cols-7 gap-1 text-center text-[12px] font-medium text-faint">
              {WEEKDAY_LABELS.map((lbl, idx) => (
                <span key={`${lbl}-${idx}`}>{lbl}</span>
              ))}
            </div>

            {/* Day grid */}
            <div className="grid grid-cols-7 gap-1">
              {Array.from({ length: totalCells }).map((_, cellIdx) => {
                const dayNum = cellIdx - leadingSlots + 1;
                if (dayNum < 1 || dayNum > daysInMonth) {
                  return <div key={`empty-${cellIdx}`} aria-hidden="true" className="h-8" />;
                }
                const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-${String(dayNum).padStart(2, "0")}`;
                const isSelected = iso === value;
                const isToday = iso === todayIso;

                return (
                  <button
                    key={iso}
                    type="button"
                    onClick={() => {
                      onChange(iso);
                      onClose();
                    }}
                    aria-pressed={isSelected}
                    aria-current={isToday ? "date" : undefined}
                    className="flex h-8 w-full items-center justify-center rounded-[8px] text-[12px] tabular-nums transition-colors duration-150 cursor-pointer"
                  >
                    <span
                      className={`inline-flex h-7 w-7 items-center justify-center rounded-full leading-none transition-colors duration-150 ${
                        isSelected
                          ? "bg-foreground font-semibold text-surface"
                          : isToday
                            ? "bg-control-hover font-medium text-foreground hover:bg-active"
                            : "text-text-soft hover:bg-control-hover hover:text-foreground"
                      }`}
                    >
                      {dayNum}
                    </span>
                  </button>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
