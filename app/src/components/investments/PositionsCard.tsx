"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronDown, Plus } from "lucide-react";
import { formatEuro, formatPercent, roundPercentagesTo100 } from "@/lib/format";
import { buildFullWidthSparkline } from "@/lib/svgCharts";
import type {
  EnvelopeFilterKey,
  InvestmentsComputedData,
  PositionItem,
} from "@/lib/financeTypes";
import { PositionBrandIcon } from "./PositionBrandIcon";
import { CHART_SWEEP_CLIP, POPOVER_MOTION } from "@/lib/chartMotion";
import { MiniProgressRing } from "@/components/ui/MiniProgressRing";
import { TrendTriangle } from "@/components/ui/TrendTriangle";

interface PositionsCardProps {
  data: InvestmentsComputedData;
  isLoadingMarket?: boolean;
  marketError?: string | null;
  onManagePositions?: () => void;
  onSelectPosition?: (position: PositionItem) => void;
}

export function PositionsCard({
  data,
  isLoadingMarket = false,
  marketError = null,
  onManagePositions,
  onSelectPosition,
}: PositionsCardProps) {
  const sparkIdPrefix = useId();
  const [envelope, setEnvelope] = useState<EnvelopeFilterKey>("all");
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    function handleEscape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, []);

  const envelopeOptions = data.envelopeOptions;
  const effectiveEnvelope = envelopeOptions.some((opt) => opt.key === envelope)
    ? envelope
    : "all";

  const filteredPositions = useMemo(() => {
    const list =
      effectiveEnvelope === "all"
        ? data.positions
        : data.positions.filter((p) => p.envelope === effectiveEnvelope);
    return [...list].sort((a, b) => b.value - a.value);
  }, [data.positions, effectiveEnvelope]);

  const positionWeightsById = useMemo(() => {
    const weights = roundPercentagesTo100(
      data.positions.map((p) => p.value),
      0
    );
    const map = new Map<string, number>();
    data.positions.forEach((p, idx) => {
      map.set(p.id, weights[idx] ?? 0);
    });
    return map;
  }, [data.positions]);

  const filteredTotal = useMemo(
    () => filteredPositions.reduce((sum, p) => sum + p.value, 0),
    [filteredPositions]
  );

  const selectedLabel =
    envelopeOptions.find((opt) => opt.key === effectiveEnvelope)?.label ??
    "Tous";

  const count = filteredPositions.length;
  const isSixMode = count >= 5 && count <= 6;
  const isScrollMode = count > 6;

  const gridLayoutClass = isScrollMode
    ? "grid grid-cols-1 gap-3 sm:grid-cols-2 auto-rows-max"
    : isSixMode
      ? "grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:grid-rows-3 sm:h-full"
      : "grid grid-cols-1 gap-3 sm:grid-cols-2 sm:grid-rows-2 sm:h-full";

  return (
    <section
      aria-label="Mes positions"
      className="flex flex-col gap-5 rounded-[18px] border border-line bg-surface p-6 sm:p-7"
    >
      {/* Header */}
      <div className="flex shrink-0 flex-wrap items-start justify-between gap-4">
        <div className="space-y-1 min-w-0 flex-1">
          <h2 className="text-[17px] font-semibold tracking-tight text-foreground">
            Mes positions
          </h2>
          <p className="text-[14px] text-muted-foreground tabular-nums">
            {count} {count > 1 ? "positions" : "position"} ·{" "}
            {formatEuro(filteredTotal)}
            {isLoadingMarket ? " · Actualisation…" : ""}
          </p>
        </div>

        {/* Envelope filter dropdown + discreet Manage/Add button */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            className="flex items-center gap-2 rounded-[8px] bg-control px-3 py-2 text-[13px] font-medium text-[#f4f4f4] transition-colors duration-200 hover:bg-control-hover active:scale-[0.98] cursor-pointer"
          >
            <span>{selectedLabel}</span>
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
                {envelopeOptions.map((opt) => {
                  const isSelected = opt.key === effectiveEnvelope;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => {
                        setEnvelope(opt.key);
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

          {onManagePositions && (
            <button
              type="button"
              onClick={onManagePositions}
              aria-label="Gérer les ordres et positions"
              title="Ajouter un ordre / Gérer les positions"
              className="flex h-[36px] w-[36px] shrink-0 items-center justify-center rounded-[8px] bg-control text-muted-foreground transition-colors duration-200 hover:bg-control-hover hover:text-foreground active:scale-[0.98] cursor-pointer"
            >
              <Plus className="h-4 w-4 stroke-[1.75]" />
            </button>
          )}
        </div>
      </div>

      {/* Dynamic adaptive grid: 2x2 full-height (1-4), 2x3 compact (5-6), or scroll fallback (>6) */}
      <div
        className={`min-h-0 flex-1 ${
          isScrollMode ? "overflow-y-auto scrollbar-none" : ""
        }`}
      >
        {filteredPositions.length === 0 ? (
          <div className="flex h-full min-h-[200px] flex-col items-center justify-center gap-2 rounded-[14px] border border-dashed border-line px-4 text-center text-[13px] text-subtle">
            <p>
              {data.positions.length === 0
                ? "Aucune position en portefeuille."
                : "Aucune position sur cette enveloppe."}
            </p>
            {marketError && (
              <p className="text-[12px] text-[#ffb085]">{marketError}</p>
            )}
            {data.positions.length === 0 && onManagePositions && (
              <button
                type="button"
                onClick={onManagePositions}
                className="rounded-[8px] bg-control px-3 py-1.5 text-[12px] font-medium text-foreground transition-colors hover:bg-control-hover cursor-pointer"
              >
                Ajouter un ordre
              </button>
            )}
          </div>
        ) : (
        <div className={gridLayoutClass}>
          {filteredPositions.map((pos, posIdx) => {
            const isPositive = pos.gainPct >= 0;
            const perfColor = isPositive ? "#02d05c" : "#ff6908";
            const formattedGain = formatPercent(Math.abs(pos.gainPct), 1);
            const displayEnvelope = pos.envelopeLabel || pos.envelope;
            const accentColor = pos.accentColor || "#4566ff";
            const portfolioWeight = positionWeightsById.get(pos.id) ?? 0;
            const { linePath, areaPath, firstYPct, lastYPct } = buildFullWidthSparkline(
              pos.sparkline
            );
            const safePrefix = sparkIdPrefix.replace(/[^a-zA-Z0-9_-]/g, "");
            const gradId = `pos-grad-${safePrefix}-${posIdx}`;

            return (
              <article
                key={pos.id}
                onClick={onSelectPosition ? () => onSelectPosition(pos) : undefined}
                role={onSelectPosition ? "button" : undefined}
                tabIndex={onSelectPosition ? 0 : undefined}
                aria-label={
                  onSelectPosition
                    ? `Renforcer ou gérer ${pos.name} (${pos.ticker})`
                    : undefined
                }
                onKeyDown={
                  onSelectPosition
                    ? (e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onSelectPosition(pos);
                        }
                      }
                    : undefined
                }
                className={`group flex flex-col rounded-[14px] bg-[#17171a] overflow-hidden ${
                  isSixMode ? "gap-2 p-3" : "gap-2.5 p-4"
                } ${
                  onSelectPosition
                    ? "cursor-pointer active:scale-[0.99]"
                    : ""
                }`}
              >
                {/* Top: Logo + Name + Ticker/Envelope on left, Portfolio weight on right */}
                <div className="flex shrink-0 items-start justify-between gap-2.5 min-w-0">
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <div
                      aria-hidden="true"
                      className="flex h-7 w-7 shrink-0 items-center justify-center"
                    >
                      <PositionBrandIcon
                        brandKey={pos.brandKey}
                        ticker={pos.ticker}
                        symbol={pos.symbol || pos.id.split("::")[0]}
                        name={pos.name}
                        accentColor={accentColor}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14px] font-medium leading-tight text-foreground">
                        {pos.name}
                      </p>
                      <p className="mt-0.5 truncate text-[12px] leading-tight text-subtle tabular-nums">
                        {pos.ticker} · {displayEnvelope}
                      </p>
                    </div>
                  </div>

                  <span className="flex shrink-0 items-center gap-1.5 text-[12px] font-medium text-subtle tabular-nums">
                    <span>{portfolioWeight} %</span>
                    <MiniProgressRing
                      percentage={portfolioWeight}
                      color={accentColor}
                      size={13}
                    />
                  </span>
                </div>

                {/* Middle: Value + Perf directly under header (matching Détail par catégorie) */}
                <div className="flex shrink-0 items-baseline justify-between gap-2">
                  <p
                    className={`font-serif font-semibold leading-none tracking-tight text-foreground tabular-nums ${
                      isSixMode
                        ? "text-[19px]"
                        : "text-[22px] sm:text-[24px]"
                    }`}
                  >
                    {formatEuro(pos.value)}
                  </p>
                  <span
                    className="inline-flex items-center gap-1 text-[12px] font-medium leading-none tabular-nums"
                    style={{ color: perfColor }}
                  >
                    <TrendTriangle
                      direction={isPositive ? "up" : "down"}
                      className="h-[7px] w-[7px]"
                    />
                    <span>{formattedGain}</span>
                  </span>
                </div>

                {/* Bottom: Sparkline filling all remaining card height */}
                <div
                  className={`relative w-full flex-1 ${
                    isSixMode ? "min-h-[28px]" : "min-h-[44px]"
                  }`}
                >
                    <div
                      aria-hidden="true"
                      style={{ top: `${firstYPct}%` }}
                      className="pointer-events-none absolute inset-x-0 -translate-y-1/2 h-[2px] bg-[radial-gradient(circle,rgba(255,255,255,0.18)_1px,transparent_1px)] bg-[length:5px_2px] bg-repeat-x"
                    />
                    <motion.div
                      key={`${data.key}-${effectiveEnvelope}-${pos.id}`}
                      {...CHART_SWEEP_CLIP}
                      className="absolute inset-0"
                    >
                      <svg
                        viewBox="0 0 100 36"
                        preserveAspectRatio="none"
                        className="h-full w-full origin-bottom overflow-visible opacity-85 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-y-[1.07] group-hover:opacity-100 group-hover:brightness-115"
                        aria-hidden="true"
                      >
                        <defs>
                          <linearGradient
                            id={gradId}
                            gradientUnits="userSpaceOnUse"
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="36"
                          >
                            <stop
                              offset="0%"
                              stopColor={perfColor}
                              stopOpacity={0.22}
                            />
                            <stop
                              offset="100%"
                              stopColor={perfColor}
                              stopOpacity={0}
                            />
                          </linearGradient>
                        </defs>
                        {areaPath && (
                          <path d={areaPath} fill={`url(#${gradId})`} />
                        )}
                        {linePath && (
                          <path
                            d={linePath}
                            fill="none"
                            stroke={perfColor}
                            strokeWidth="1.6"
                            strokeLinecap="round"
                            vectorEffect="non-scaling-stroke"
                          />
                        )}
                      </svg>

                      {/* Luminous endpoint dot appearing cleanly on mini-card hover */}
                      <span
                        aria-hidden="true"
                        style={{
                          left: "100%",
                          top: `${lastYPct}%`,
                          backgroundColor: `${perfColor}40`,
                        }}
                        className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 flex h-3 w-3 items-center justify-center rounded-full opacity-0 scale-75 transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:opacity-100 group-hover:scale-100"
                      >
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{
                            backgroundColor: isPositive ? "#b8ffd4" : "#ffd2b3",
                          }}
                        />
                      </span>
                    </motion.div>
                </div>
              </article>
            );
          })}
        </div>
        )}
      </div>
    </section>
  );
}
