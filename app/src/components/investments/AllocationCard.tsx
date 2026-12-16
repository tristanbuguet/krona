"use client";

import { useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { formatEuro, formatPercent, roundPercentagesTo100 } from "@/lib/format";
import type {
  AllocationViewKey,
  InvestmentsComputedData,
} from "@/lib/financeTypes";
import { CHART_EASE, CHART_TRANSITION } from "@/lib/chartMotion";
import { MiniProgressRing } from "@/components/ui/MiniProgressRing";
import { SegmentedControl } from "@/components/ui/SegmentedControl";

interface AllocationCardProps {
  data: InvestmentsComputedData;
}

interface AllocationSlice {
  id: string;
  label: string;
  value: number;
  sharePct: number;
  color: string;
}

const ASSET_CLASS_COLORS: Record<string, string> = {
  "ETF Actions": "#4566ff",
  "Actions US": "#02d05c",
  "Actions EU": "#ff6908",
  ETF: "#4566ff",
  Actions: "#02d05c",
  "Or & Matières": "#f59e0b",
  Crypto: "#a163f0",
  Autre: "#64748b",
};

const ASSET_CLASS_PALETTE = [
  "#4566ff",
  "#02d05c",
  "#ff6908",
  "#a163f0",
  "#38bdf8",
  "#eab308",
  "#f43f5e",
  "#2dd4bf",
];

export function AllocationCard({ data }: AllocationCardProps) {
  const [view, setView] = useState<AllocationViewKey>("assets");
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const { slices, totalValue } = useMemo(() => {
    const total = data.positions.reduce((sum, p) => sum + p.value, 0);

    if (view === "envelopes") {
      const shares = roundPercentagesTo100(
        data.envelopes.map((e) => e.amount),
        1
      );
      const list: AllocationSlice[] = data.envelopes.map((env, idx) => ({
        id: env.id,
        label: env.label,
        value: env.amount,
        sharePct: shares[idx] ?? 0,
        color: env.color,
      }));
      return { slices: list, totalValue: total };
    }

    const byClass = new Map<string, number>();
    for (const pos of data.positions) {
      const cls = pos.assetClass || "Autre";
      byClass.set(cls, (byClass.get(cls) ?? 0) + pos.value);
    }

    const sorted = Array.from(byClass.entries()).sort((a, b) => b[1] - a[1]);
    const shares = roundPercentagesTo100(
      sorted.map(([, v]) => v),
      1
    );

    const list: AllocationSlice[] = sorted.map(([label, value], idx) => ({
      id: label,
      label,
      value,
      sharePct: shares[idx] ?? 0,
      color:
        ASSET_CLASS_COLORS[label] ??
        ASSET_CLASS_PALETTE[idx % ASSET_CLASS_PALETTE.length],
    }));

    return { slices: list, totalValue: total };
  }, [data.positions, data.envelopes, view]);

  const activeSlice =
    hoveredId !== null
      ? slices.find((s) => s.id === hoveredId) ?? null
      : null;

  // SVG Ring Donut geometry
  const size = 140;
  const center = size / 2;
  const radius = 52;
  const strokeWidth = 14;
  const circumference = 2 * Math.PI * radius;
  const gapPx = slices.length > 1 ? 4 : 0;

  let cumulativeOffset = 0;
  const segments = slices.map((slice) => {
    const rawLen = (slice.sharePct / 100) * circumference;
    const dashLen = Math.max(0, rawLen - gapPx);
    const dashOffset = -cumulativeOffset;
    cumulativeOffset += rawLen;
    return { ...slice, dashLen, dashOffset };
  });

  const animKey = `${data.key}-${view}`;

  return (
    <article
      onMouseLeave={() => setHoveredId(null)}
      className="flex flex-col gap-4 rounded-[18px] border border-[#2b2b2d] bg-[#121214] p-5 sm:p-6"
    >
      {/* Header */}
      <div className="flex min-h-[32px] items-center justify-between gap-3">
        <h2 className="text-[17px] font-semibold tracking-tight text-[#f5f5f5]">
          Répartition
        </h2>

        {/* Segmented control */}
        <SegmentedControl
          options={[
            { key: "assets", label: "Actifs" },
            { key: "envelopes", label: "Enveloppes" },
          ]}
          value={view}
          onChange={(next) => {
            setView(next);
            setHoveredId(null);
          }}
          ariaLabel="Vue de répartition"
        />
      </div>

      {/* Donut + synchronized legend */}
      {slices.length === 0 ? (
        <div className="flex h-[248px] items-center justify-center rounded-[12px] border border-dashed border-[#2b2b2d] px-4 text-center text-[13px] text-[#8e8e92]">
          Aucune position à répartir.
        </div>
      ) : (
      <div className="flex min-h-[248px] sm:h-[248px] min-h-0 flex-col items-center justify-center gap-5 sm:flex-row sm:items-center sm:justify-between">
        {/* Donut SVG with centered inline readout */}
        <div className="relative flex h-[140px] w-[140px] shrink-0 items-center justify-center">
          <svg
            viewBox={`0 0 ${size} ${size}`}
            className="h-full w-full -rotate-90 overflow-visible"
            role="img"
            aria-label="Répartition du portefeuille"
          >
            <circle
              cx={center}
              cy={center}
              r={radius}
              fill="none"
              stroke="#202024"
              strokeWidth={strokeWidth}
            />
            {segments.map((seg) => {
              const isHovered = hoveredId === seg.id;
              const isDimmed = hoveredId !== null && !isHovered;
              return (
                <motion.circle
                  key={`${animKey}-${seg.id}`}
                  cx={center}
                  cy={center}
                  r={radius}
                  fill="none"
                  stroke={seg.color}
                  strokeDashoffset={seg.dashOffset}
                  strokeLinecap="round"
                  initial={{
                    strokeDasharray: `0 ${circumference}`,
                    strokeWidth,
                    opacity: 0,
                  }}
                  animate={{
                    strokeDasharray: `${seg.dashLen} ${circumference}`,
                    strokeWidth: isHovered ? strokeWidth + 2 : strokeWidth,
                    opacity: isDimmed ? 0.45 : 1,
                  }}
                  transition={{
                    strokeDasharray: CHART_TRANSITION,
                    strokeWidth: { duration: 0.2, ease: CHART_EASE },
                    opacity: { duration: 0.2, ease: CHART_EASE },
                  }}
                  onMouseEnter={() => setHoveredId(seg.id)}
                  className="cursor-pointer"
                />
              );
            })}
          </svg>

          {/* Center label updated inline on hover */}
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-3 text-center">
            <AnimatePresence mode="popLayout" initial={false}>
              {activeSlice ? (
                <motion.div
                  key={activeSlice.id}
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ duration: 0.14, ease: "easeOut" }}
                  className="flex flex-col items-center"
                >
                  <span className="font-serif text-[20px] font-semibold leading-tight text-[#f5f5f5] tabular-nums">
                    {formatPercent(activeSlice.sharePct, 1)}
                  </span>
                  <span className="max-w-[84px] truncate text-[11px] text-[#a0a0a2]">
                    {activeSlice.label}
                  </span>
                </motion.div>
              ) : (
                <motion.div
                  key="total-center"
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ duration: 0.14, ease: "easeOut" }}
                  className="flex flex-col items-center"
                >
                  <span className="font-serif text-[19px] font-semibold leading-tight text-[#f5f5f5] tabular-nums">
                    {formatEuro(totalValue)}
                  </span>
                  <span className="text-[11px] text-[#a0a0a2]">Total</span>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Clean interactive legend */}
        <div className="flex w-full max-h-full min-w-0 flex-1 flex-col gap-1.5 overflow-y-auto no-scrollbar">
          {slices.map((slice) => {
            const isHovered = hoveredId === slice.id;
            const isDimmed = hoveredId !== null && !isHovered;
            return (
              <div
                key={slice.id}
                onMouseEnter={() => setHoveredId(slice.id)}
                className={`flex cursor-pointer items-center justify-between gap-2.5 rounded-[10px] px-2.5 py-2 transition-all duration-150 ${
                  isHovered
                    ? "bg-[#1c1c1e]"
                    : isDimmed
                      ? "opacity-55"
                      : "hover:bg-[#1c1c1e]"
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    aria-hidden="true"
                    style={{ backgroundColor: slice.color }}
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                  />
                  <span className="truncate text-[13px] font-medium text-[#f5f5f5]">
                    {slice.label}
                  </span>
                </div>

                <div className="shrink-0 text-right tabular-nums">
                  <p className="text-[13px] font-medium text-[#f5f5f5]">
                    {formatEuro(slice.value)}
                  </p>
                  <p className="mt-0.5 flex items-center justify-end gap-1.5 text-[11px] text-[#8e8e92]">
                    <span>{formatPercent(slice.sharePct, 1)}</span>
                    <MiniProgressRing
                      percentage={slice.sharePct}
                      color={slice.color}
                      size={12}
                      strokeWidth={2}
                    />
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      )}
    </article>
  );
}
