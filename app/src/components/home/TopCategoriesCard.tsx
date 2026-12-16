"use client";

import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronDown } from "lucide-react";
import { TrendTriangle } from "@/components/ui/TrendTriangle";
import { formatEuro } from "@/lib/format";
import type { AccountFilterKey, HomeComputedData } from "@/lib/financeTypes";
import { CHART_TRANSITION, POPOVER_MOTION } from "@/lib/chartMotion";
import { useSettings } from "@/components/SettingsProvider";

interface TopCategoriesCardProps {
  data: HomeComputedData;
}

export function TopCategoriesCard({ data }: TopCategoriesCardProps) {
  const { settings } = useSettings();
  const [account, setAccount] = useState<AccountFilterKey>("all");
  const [menuOpen, setMenuOpen] = useState(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const alertThreshold = settings.categoryAlertThreshold;
  const alertLineBottom = Math.min(95, Math.max(8, alertThreshold));

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const accountOptions = data.accountOptions;
  const effectiveAccount = data.categoriesByAccount[account] ? account : "all";
  const categories = data.categoriesByAccount[effectiveAccount] ?? [];
  const totalScopeSpent = categories.reduce((sum, c) => sum + c.spent, 0);
  const animKey = `${data.key}-${effectiveAccount}`;
  const hoveredCat =
    hoveredId !== null
      ? categories.find((cat) => cat.id === hoveredId) ?? null
      : null;
  const selectedAccountLabel =
    accountOptions.find((opt) => opt.key === effectiveAccount)?.label ??
    "Tous les comptes";

  return (
    <section
      aria-label="Principales catégories"
      className="flex flex-col gap-5 rounded-[18px] border border-line bg-surface p-6 sm:p-7"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1 min-w-0 flex-1">
          <h2 className="text-[17px] font-semibold tracking-tight text-foreground">
            Principales catégories
          </h2>
          <div className="relative h-5 overflow-hidden">
            <AnimatePresence mode="popLayout" initial={false}>
              {hoveredCat ? (
                <motion.div
                  key={hoveredCat.id}
                  initial={{ opacity: 0, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -5 }}
                  transition={{ duration: 0.16, ease: "easeOut" }}
                  className="flex h-5 items-center gap-2 text-[14px] leading-5 whitespace-nowrap tabular-nums"
                >
                  <span
                    aria-hidden="true"
                    style={{ backgroundColor: hoveredCat.color }}
                    className="h-2 w-2 shrink-0 rounded-full"
                  />
                  <span className="truncate text-muted-foreground">
                    <strong className="font-medium text-foreground">
                      {hoveredCat.label}
                    </strong>{" "}
                    · {formatEuro(hoveredCat.spent)} ({hoveredCat.percentage} % des dépenses)
                  </span>
                </motion.div>
              ) : (
                <motion.p
                  key="default-subtitle"
                  initial={{ opacity: 0, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -5 }}
                  transition={{ duration: 0.16, ease: "easeOut" }}
                  className="h-5 truncate text-[14px] leading-5 text-muted-foreground"
                >
                  Part dans les dépenses du mois
                </motion.p>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Account dropdown */}
        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            className="flex items-center gap-2 rounded-[8px] bg-control px-3 py-2 text-[13px] font-medium text-[#f4f4f4] transition-colors duration-200 hover:bg-control-hover active:scale-[0.98] cursor-pointer"
          >
            <span>{selectedAccountLabel}</span>
            <ChevronDown
              className={`h-3.5 w-3.5 text-muted-foreground stroke-[1.75] transition-transform duration-200 ${
                menuOpen ? "rotate-180" : ""
              }`}
            />
          </button>

          <AnimatePresence>
            {menuOpen && (
              <motion.div
                {...POPOVER_MOTION}
                style={{ transformOrigin: "top right" }}
                className="absolute right-0 z-20 mt-2 w-48 rounded-[10px] border border-[#363639] bg-surface-raised p-1 shadow-xl"
              >
                {accountOptions.map((opt) => {
                  const isSelected = opt.key === effectiveAccount;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => {
                        setAccount(opt.key);
                        setMenuOpen(false);
                      }}
                      className={`flex w-full items-center justify-between rounded-[7px] px-3 py-2 text-left text-[13px] transition-colors duration-150 cursor-pointer ${
                        isSelected
                          ? "bg-control font-medium text-foreground"
                          : "text-muted-foreground hover:bg-control hover:text-foreground"
                      }`}
                    >
                      <span>{opt.label}</span>
                      {isSelected && (
                        <span className="h-1.5 w-1.5 rounded-full bg-positive" />
                      )}
                    </button>
                  );
                })}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Category Share Columns (stretches to fill all available height) */}
      {categories.length === 0 ? (
        <div className="flex flex-1 min-h-[245px] items-center justify-center rounded-[12px] border border-dashed border-line px-4 text-center text-[13px] text-subtle">
          {settings.bankConnected
            ? "Aucune dépense sur ce compte ce mois-ci."
            : "Connectez votre banque pour suivre vos dépenses par catégorie."}
        </div>
      ) : (
        <div className="flex flex-1 flex-col justify-end gap-3">
          <div className="relative flex-1 min-h-[245px] w-full">
            {/* Horizontal round-dotted threshold line */}
            <div
              aria-hidden="true"
              style={{ bottom: `${alertLineBottom}%` }}
              className="pointer-events-none absolute inset-x-0 z-10 h-[2px] translate-y-1/2 bg-[radial-gradient(circle,#5c5c64_1px,transparent_1px)] bg-[length:6px_2px] bg-repeat-x transition-[bottom] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
            />

            {/* Threshold label pill */}
            <div
              style={{ bottom: `calc(${alertLineBottom}% - 13px)` }}
              className="pointer-events-none absolute right-2 z-20 rounded-[5px] bg-control px-2 py-1 text-[11px] font-normal text-[#d2d2d4] tabular-nums transition-[bottom] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
            >
              Alerte à {alertThreshold} %
            </div>

            {/* Columns */}
            <div
              className="grid h-full gap-3 sm:gap-4"
              style={{
                gridTemplateColumns: `repeat(${Math.max(categories.length, 1)}, minmax(0, 1fr))`,
              }}
            >
              {categories.map((cat) => {
                const isHovered = hoveredId === cat.id;
                const isDimmed = hoveredId !== null && !isHovered;
                return (
                  <div
                    key={cat.id}
                    onMouseEnter={() => setHoveredId(cat.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    className="relative flex h-full flex-col justify-end overflow-visible rounded-[10px] cursor-pointer"
                  >
                    {/* Diagonal hatched lines filling the track behind the bar */}
                    <div
                      aria-hidden="true"
                      className="bg-diagonal-hatch pointer-events-none absolute inset-0 overflow-hidden rounded-[10px]"
                    />

                    {/* Floating trend badge (highest M-1 progression) */}
                    {cat.trendDelta && (
                      <motion.div
                        key={`${animKey}-badge-${cat.id}`}
                        initial={{ bottom: "0%", opacity: 0 }}
                        animate={{
                          bottom: `calc(${Math.min(Math.max(cat.percentage, 14), 95)}% - 13px)`,
                          opacity: 1,
                        }}
                        transition={CHART_TRANSITION}
                        className="pointer-events-none absolute left-1/2 z-20 -translate-x-1/2 flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-[#18181b] shadow-md whitespace-nowrap tabular-nums"
                      >
                        <TrendTriangle
                          direction="up"
                          className="h-2 w-2 text-[#18181b]"
                        />
                        <span>{cat.trendDelta.replace(/^[+-]/, "")}</span>
                      </motion.div>
                    )}

                    {/* Filled vertical bar */}
                    <motion.div
                      key={`${animKey}-bar-${cat.id}`}
                      initial={{ height: "0%" }}
                      animate={{
                        height: `${Math.min(100, Math.max(14, cat.percentage))}%`,
                      }}
                      transition={CHART_TRANSITION}
                      style={{
                        backgroundColor: cat.color,
                      }}
                      className={`relative z-10 flex w-full items-end overflow-hidden rounded-[10px] px-3 pb-3.5 transition-[filter,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        isHovered ? "brightness-110" : isDimmed ? "opacity-75" : ""
                      }`}
                    >
                      <span
                        style={{ color: cat.textColor }}
                        className="text-[16px] sm:text-[18px] font-semibold leading-none tabular-nums"
                      >
                        {cat.percentage} %
                      </span>
                    </motion.div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Category labels */}
          <div
            className="grid gap-3 sm:gap-4 text-center"
            style={{
              gridTemplateColumns: `repeat(${Math.max(categories.length, 1)}, minmax(0, 1fr))`,
            }}
          >
            {categories.map((cat) => (
              <span
                key={cat.id}
                className={`truncate text-[13px] transition-colors duration-150 ${
                  hoveredId === cat.id ? "text-foreground" : "text-muted-foreground"
                }`}
              >
                {cat.label}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Context footer */}
      <div className="flex items-center justify-between gap-2 pt-1 text-[12px] text-muted-foreground tabular-nums">
        <div className="flex items-center gap-2">
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#68686d]" />
          <span>Seuil d&apos;alerte à {alertThreshold} % des dépenses</span>
        </div>
        {totalScopeSpent > 0 && (
          <span className="text-subtle">
            Top {categories.length} : {formatEuro(totalScopeSpent)}
          </span>
        )}
      </div>
    </section>
  );
}
