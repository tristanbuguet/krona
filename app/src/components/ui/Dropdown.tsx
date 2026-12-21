"use client";

import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown } from "lucide-react";
import { anchoredOrigin, popoverMotion } from "@/lib/chartMotion";
import { FloatingCoords, computeAnchoredRect } from "@/components/investments/orderForm";

export interface DropdownOption<T extends string> {
  value: T;
  label: string;
  /** Pastille de couleur (catégorie, compte…). */
  dot?: string;
}

interface DropdownProps<T extends string> {
  options: ReadonlyArray<DropdownOption<T>>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  /** « pill » : barre d'outils d'une carte. « field » : champ de formulaire pleine largeur. */
  variant?: "pill" | "field";
  /** Libellé affiché au-dessus du champ (variante « field »). */
  label?: string;
  align?: "left" | "right";
  menuWidth?: number;
  /** Ouverture contrôlée (facultatif) : un seul menu ouvert à la fois dans un formulaire. */
  isOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
  /** Icône avant le libellé du déclencheur. */
  icon?: ReactNode;
  /** Libellé court du déclencheur, à la place du libellé de l'option choisie. */
  triggerLabel?: string;
}

const ROW_HEIGHT = 36;

/** Menu déroulant unique de Krona : même déclencheur, même menu, Échap et clic extérieur. */
export function Dropdown<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  variant = "pill",
  label,
  align = variant === "field" ? "left" : "right",
  menuWidth = 192,
  isOpen: controlledOpen,
  onOpenChange,
  className = "",
  icon,
  triggerLabel,
}: DropdownProps<T>) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const isOpen = controlledOpen ?? uncontrolledOpen;
  const setOpen = useCallback(
    (next: boolean) => {
      if (onOpenChange) onOpenChange(next);
      if (controlledOpen === undefined) setUncontrolledOpen(next);
    },
    [onOpenChange, controlledOpen]
  );

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<FloatingCoords | null>(null);
  const selected = options.find((opt) => opt.value === value);

  const updateCoords = useCallback(() => {
    if (!triggerRef.current) return;
    const estH = Math.min(320, options.length * ROW_HEIGHT + 10);
    const triggerW = triggerRef.current.getBoundingClientRect().width;
    setCoords(
      computeAnchoredRect(triggerRef.current, Math.max(triggerW, menuWidth), estH, align === "right")
    );
  }, [options.length, menuWidth, align]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    updateCoords();
    window.addEventListener("resize", updateCoords);
    window.addEventListener("scroll", updateCoords, true);
    return () => {
      window.removeEventListener("resize", updateCoords);
      window.removeEventListener("scroll", updateCoords, true);
    };
  }, [isOpen, updateCoords]);

  useEffect(() => {
    if (!isOpen) return;
    function handleOutside(event: MouseEvent | TouchEvent) {
      const target = event.target as Node | null;
      if (target && !triggerRef.current?.contains(target) && !menuRef.current?.contains(target)) {
        setOpen(false);
      }
    }
    function handleEscape(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") {
        event.stopImmediatePropagation();
        setOpen(false);
        triggerRef.current?.focus();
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
  }, [isOpen, setOpen]);

  const triggerClass =
    variant === "field"
      ? "flex h-[36px] w-full items-center justify-between gap-2 rounded-[8px] bg-control px-3 text-[13px] font-medium text-foreground transition-colors duration-200 hover:bg-control-hover active:scale-[0.98] cursor-pointer"
      : "flex items-center gap-2 whitespace-nowrap rounded-[8px] bg-control px-3 py-2 text-[13px] font-medium text-foreground transition-colors duration-200 hover:bg-control-hover active:scale-[0.98] cursor-pointer";

  const trigger = (
    <button
      ref={triggerRef}
      type="button"
      onClick={() => setOpen(!isOpen)}
      aria-haspopup="listbox"
      aria-expanded={isOpen}
      aria-label={ariaLabel}
      className={triggerClass}
    >
      <span className="flex min-w-0 items-center gap-2">
        {icon}
        {selected?.dot && (
          <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: selected.dot }} />
        )}
        <span className="truncate">{triggerLabel ?? selected?.label ?? value}</span>
      </span>
      <ChevronDown
        className={`h-3.5 w-3.5 shrink-0 text-muted-foreground stroke-[1.75] transition-transform duration-200 ${
          isOpen ? "rotate-180" : ""
        }`}
      />
    </button>
  );

  return (
    <div className={variant === "field" ? `space-y-1 ${className}` : `relative ${className}`}>
      {variant === "field" && label && <span className="block text-[12px] text-subtle">{label}</span>}
      {trigger}
      {/* Rendu dans <body> : un parent transformé ou flouté (menu, fenêtre) ne le coupe pas. */}
      {typeof document !== "undefined" &&
        createPortal(
      <AnimatePresence>
        {isOpen && coords && (
          <motion.div
            ref={menuRef}
            role="listbox"
            aria-label={ariaLabel}
            data-dropdown-menu
            {...popoverMotion(coords.placement)}
            style={{
              position: "fixed",
              top: coords.top,
              left: coords.left,
              width: coords.width,
              transformOrigin: anchoredOrigin(coords.originX, coords.placement),
            }}
            className="z-[70] max-h-[320px] overflow-y-auto overscroll-contain no-scrollbar rounded-[12px] border border-line bg-surface-raised p-1 shadow-[0_20px_44px_-10px_rgba(0,0,0,0.8)]"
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
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-[8px] px-3 py-2 text-left text-[13px] transition-colors duration-150 cursor-pointer ${
                    isSelected
                      ? "bg-control font-medium text-foreground"
                      : "text-muted-foreground hover:bg-control hover:text-foreground"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    {opt.dot && (
                      <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: opt.dot }} />
                    )}
                    <span className="truncate">{opt.label}</span>
                  </span>
                  {isSelected && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-positive" />}
                </button>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>,
          document.body
        )}
    </div>
  );
}
