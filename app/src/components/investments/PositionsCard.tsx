"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useEntryAnimation } from "@/components/ui/EntryAnimation";
import { motion } from "framer-motion";
import { Plus } from "lucide-react";
import { formatEuro, formatPercent, roundPercentagesTo100 } from "@/lib/format";
import { buildLinearPath } from "@/lib/svgCharts";
import {
  buildAreaPath,
  resampleByX,
  type PositionChartRange,
  type PositionChartSeries,
} from "@/lib/chartScrub";
import {
  ChartCursorDot,
  ChartReferenceLine,
  SplitPath,
  useChartScrub,
} from "@/components/ui/ChartScrub";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { usePositionCharts } from "./usePositionCharts";
import type {
  EnvelopeFilterKey,
  InvestmentsComputedData,
  PositionItem,
} from "@/lib/financeTypes";
import { PositionBrandIcon } from "./PositionBrandIcon";
import { CHART_SWEEP_CLIP } from "@/lib/chartMotion";
import { Dropdown } from "@/components/ui/Dropdown";
import { MiniProgressRing } from "@/components/ui/MiniProgressRing";
import { TrendTriangle } from "@/components/ui/TrendTriangle";
import { PALETTE } from "@/lib/palette";
import { CHART_CARD_H } from "@/lib/responsive";

export const POSITION_RANGE_OPTIONS: { key: PositionChartRange; label: string }[] = [
  { key: "1d", label: "1 jour" },
  { key: "1m", label: "1 mois" },
  { key: "1y", label: "1 an" },
  { key: "buy", label: "Achat" },
];

const RANGE_SUFFIX: Record<PositionChartRange, string> = {
  "1d": "auj.",
  "1m": "1 mois",
  "1y": "1 an",
  buy: "depuis l'achat",
};

/** Ce que représente la ligne pointillée, écrit sous la courbe de la fiche. */
const REFERENCE_LABEL: Record<PositionChartRange, string> = {
  "1d": "Clôture de la veille",
  "1m": "Il y a 1 mois",
  "1y": "Il y a 1 an",
  buy: "Votre prix moyen",
};

/** Points des tracés, identiques d'une période à l'autre pour la transition. */
const TILE_MORPH_POINTS = 96;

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
  const [envelope, setEnvelope] = useState<EnvelopeFilterKey>("all");
  const [chartRange, setChartRange] = useState<PositionChartRange>("1d");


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

  const seriesById = usePositionCharts(filteredPositions, chartRange);

  const filteredTotal = useMemo(
    () => filteredPositions.reduce((sum, p) => sum + p.value, 0),
    [filteredPositions]
  );


  // Grille sans trou : 2 colonnes, et quand le nombre est impair la plus grosse position
  // prend toute la largeur. Jusqu'à 4, les tuiles remplissent la carte. Au-delà, elles gardent
  // la taille qu'elles ont à 4 (2 rangées visibles) et la carte défile rangée par rangée.
  const count = filteredPositions.length;
  const isScrollMode = count > 4;
  const hasWideFirst = count % 2 === 1;
  const rowCount = Math.max(1, Math.ceil(count / 2));

  const scrollRef = useRef<HTMLDivElement>(null);
  const [viewportH, setViewportH] = useState(0);
  const [canScrollMore, setCanScrollMore] = useState(false);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const update = () => {
      setViewportH(el.clientHeight);
      setCanScrollMore(el.scrollHeight - el.scrollTop - el.clientHeight > 4);
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    if (typeof ResizeObserver === "undefined") {
      return () => el.removeEventListener("scroll", update);
    }
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => {
      el.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, [count]);

  const GRID_GAP = 12;
  // Hauteur d'une rangée quand la carte défile : la moitié de la zone visible.
  const scrollRowH = viewportH > 0 ? Math.max(120, (viewportH - GRID_GAP) / 2) : 150;

  // Téléphone : une position par ligne (nom, mini-courbe, valeur), la carte s'allonge avec elles.
  const gridLayoutClass = isScrollMode
    ? "grid grid-cols-1 gap-2 sm:grid-cols-2 sm:gap-3 sm:auto-rows-[148px] lg:auto-rows-[var(--pos-row-h)]"
    : "grid grid-cols-1 gap-2 sm:grid-cols-2 sm:gap-3 sm:auto-rows-[148px] lg:h-full lg:auto-rows-auto lg:grid-rows-[repeat(var(--pos-rows),minmax(0,1fr))]";

  return (
    <section
      aria-label="Mes positions"
      className={`flex flex-col gap-5 rounded-[18px] border border-line bg-surface p-5 sm:p-6 lg:[contain:size] ${CHART_CARD_H}`}
    >
      {/* Header */}
      <div className="flex shrink-0 flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1 basis-[200px] space-y-1">
          <h2 className="text-[17px] font-semibold tracking-tight text-foreground">
            Mes positions
          </h2>
          <p className="text-[14px] text-muted-foreground tabular-nums">
            {count} {count > 1 ? "positions" : "position"} ·{" "}
            {formatEuro(filteredTotal)}
            {isLoadingMarket ? " · Actualisation…" : ""}
          </p>
        </div>

        {/* Période des courbes, filtre d'enveloppe et ajout d'ordre */}
        <div className="flex shrink-0 items-center gap-2 max-sm:w-full max-sm:flex-wrap">
          <SegmentedControl
            className="max-sm:mr-auto"
            options={POSITION_RANGE_OPTIONS}
            value={chartRange}
            onChange={setChartRange}
            ariaLabel="Période des courbes"
          />
          <Dropdown
            ariaLabel="Filtrer par enveloppe"
            options={envelopeOptions.map((opt) => ({ value: opt.key, label: opt.label }))}
            value={effectiveEnvelope}
            onChange={(key) => setEnvelope(key as EnvelopeFilterKey)}
          />

          {onManagePositions && (
            <button
              type="button"
              onClick={onManagePositions}
              aria-label="Ajouter un ordre"
              title="Ajouter un ordre"
              className="flex h-[36px] w-[36px] shrink-0 items-center justify-center rounded-[8px] bg-control text-muted-foreground transition-colors duration-200 hover:bg-control-hover hover:text-foreground active:scale-[0.98] cursor-pointer"
            >
              <Plus className="h-4 w-4 stroke-[1.75]" />
            </button>
          )}
        </div>
      </div>

      {/* Grille : 1 à 4 positions en pleine hauteur, au-delà défilement rangée par rangée */}
      <div
        ref={scrollRef}
        className={`relative min-h-0 flex-1 ${
          isScrollMode
            ? "lg:snap-y lg:snap-mandatory lg:overflow-y-auto lg:overscroll-contain scrollbar-none"
            : ""
        } ${
          isScrollMode && canScrollMore
            ? "lg:[mask-image:linear-gradient(to_bottom,black_calc(100%-40px),transparent)]"
            : ""
        }`}
      >
        {filteredPositions.length === 0 ? (
          <div className="flex h-full min-h-[200px] flex-col items-center justify-center gap-2 rounded-[12px] border border-dashed border-line px-4 text-center text-[13px] text-subtle">
            <p>
              {data.positions.length === 0
                ? "Aucune position en portefeuille."
                : "Aucune position sur cette enveloppe."}
            </p>
            {marketError && (
              <p className="text-[12px] text-negative-soft">{marketError}</p>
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
        <div
          className={gridLayoutClass}
          style={{
            ["--pos-rows" as string]: rowCount,
            ["--pos-row-h" as string]: `${scrollRowH}px`,
          }}
        >
          {filteredPositions.map((pos, posIdx) => (
            <PositionTile
              key={pos.id}
              pos={pos}
              series={seriesById.get(pos.id) ?? null}
              range={chartRange}
              animKey={`${data.key}-${effectiveEnvelope}-${pos.id}`}
              weight={positionWeightsById.get(pos.id) ?? 0}
              isWide={hasWideFirst && posIdx === 0}
              snap={isScrollMode}
              onSelect={onSelectPosition}
            />
          ))}
        </div>
        )}
      </div>
    </section>
  );
}

function formatCursorTime(t: number, range: PositionChartRange): string {
  const date = new Date(t);
  if (range === "1d") {
    return new Intl.DateTimeFormat("fr-FR", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Europe/Paris",
    }).format(date);
  }
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "short",
    ...(range === "1y" || range === "buy" ? { year: "numeric" as const } : {}),
  }).format(date);
}

interface PositionTileProps {
  pos: PositionItem;
  series: PositionChartSeries | null;
  range: PositionChartRange;
  animKey: string;
  weight: number;
  isWide: boolean;
  /** Aligne la tuile sur le défilement rangée par rangée. */
  snap?: boolean;
  onSelect?: (position: PositionItem) => void;
  /** « detail » : grande courbe seule, dans la fiche d'une position (sans logo ni nom). */
  variant?: "tile" | "detail";
  /** Cours d'une part : la fiche affiche le cours du titre, pas la valeur de la ligne. */
  unitPrice?: number;
  unitPriceLabel?: string;
}

/**
 * Tuile d'une position : valeur, variation sur la période et courbe qu'on parcourt au survol
 * (valeur et variation suivent le curseur, la suite de la courbe passe en gris).
 */
export function PositionTile({
  pos,
  series,
  range,
  animKey,
  weight,
  isWide,
  snap = false,
  onSelect,
  variant = "tile",
  unitPrice,
  unitPriceLabel,
}: PositionTileProps) {
  const entry = useEntryAnimation();
  const isDetail = variant === "detail";
  const chartRef = useRef<HTMLDivElement>(null);
  const pressXRef = useRef<number | null>(null);
  const [size, setSize] = useState({ width: 240, height: 56 });
  const gradId = useId().replace(/[^a-zA-Z0-9_-]/g, "");

  useEffect(() => {
    const el = chartRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize({ width: Math.round(rect.width), height: Math.round(rect.height) });
      }
    };
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Sans série (chargement, titre sans cotation) : la sparkline du moteur, sans dates.
  const points = useMemo(
    () =>
      series?.points ??
      pos.sparkline.map((value, idx) => ({ t: idx, value })),
    [series, pos.sparkline]
  );
  const domain: [number, number] = series?.domain ?? [0, Math.max(points.length - 1, 1)];
  const baseline = series?.baseline ?? points[0]?.value ?? pos.value;
  const hasDates = series !== null;
  // Même courbe à un facteur près : valeur de la ligne sur la tuile, cours d'une part sur la fiche.
  const formatValue = (value: number) =>
    isDetail && unitPrice && pos.value > 0
      ? formatEuro((value * unitPrice) / pos.value, { decimals: 2 })
      : formatEuro(value);

  const { width, height } = size;
  const padTop = 6;
  const padBottom = 4;
  const values = points.map((p) => p.value);
  const minVal = Math.min(...values, baseline);
  const maxVal = Math.max(...values, baseline);
  const span = Math.max(maxVal - minVal, maxVal * 0.002, 0.01);
  const xOf = (t: number) => ((t - domain[0]) / Math.max(domain[1] - domain[0], 1)) * width;
  const yOf = (v: number) => padTop + (1 - (v - minVal) / span) * (height - padTop - padBottom);

  const coords = points.map((p) => ({ x: xOf(p.t), y: yOf(p.value) }));
  const xs = useMemo(() => coords.map((c) => c.x), [coords]);
  const scrub = useChartScrub(xs, width);
  const activeIdx = scrub.activeIdx;

  const draw = resampleByX(coords, TILE_MORPH_POINTS);
  const linePath = buildLinearPath(draw);
  const areaPath = buildAreaPath(linePath, draw, height);

  const lastValue = points[points.length - 1]?.value ?? pos.value;
  const shownValue = activeIdx !== null ? points[activeIdx]?.value ?? lastValue : pos.value;
  const changePct = baseline > 0 ? ((activeIdx !== null ? shownValue : lastValue) / baseline - 1) * 100 : 0;
  const isPositive = changePct >= 0;
  const perfColor = isPositive ? PALETTE.positive : PALETTE.negative;
  const accentColor = pos.accentColor || PALETTE.brandBlue;
  const cursorX = activeIdx !== null ? coords[activeIdx]?.x ?? null : null;
  const focus = coords[activeIdx ?? coords.length - 1];
  const caption =
    activeIdx !== null && hasDates ? formatCursorTime(points[activeIdx].t, range) : RANGE_SUFFIX[range];

  return (
    <article
      onPointerDownCapture={(e) => {
        pressXRef.current = e.clientX;
      }}
      onClick={
        onSelect
          ? (e) => {
              // Un glissé sur la courbe sert à la parcourir, pas à ouvrir le détail.
              const start = pressXRef.current;
              if (start !== null && Math.abs(e.clientX - start) > 8) return;
              onSelect(pos);
            }
          : undefined
      }
      role={onSelect ? "button" : undefined}
      tabIndex={onSelect ? 0 : undefined}
      aria-label={onSelect ? `Voir le détail de ${pos.name} (${pos.ticker})` : undefined}
      onKeyDown={
        onSelect
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onSelect(pos);
              }
            }
          : undefined
      }
      className={`group flex rounded-[12px] bg-field overflow-hidden ${
        isWide ? "sm:col-span-2" : ""
      } ${
        isDetail
          ? "flex-col gap-3 p-4"
          : "flex-row items-center gap-2.5 px-3 py-3 sm:flex-col sm:items-stretch sm:gap-2.5 sm:p-4"
      } ${snap ? "snap-start" : ""} ${
        onSelect ? "cursor-pointer active:scale-[0.99]" : ""
      }`}
    >
      {/* Logo, nom, ticker et enveloppe ; poids dans le portefeuille à droite */}
      {!isDetail && (
      <div className="flex min-w-0 flex-1 items-start justify-between gap-2.5 sm:flex-none sm:shrink-0">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <div aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center">
            <PositionBrandIcon
              brandKey={pos.brandKey}
              ticker={pos.ticker}
              symbol={pos.symbol || pos.id.split("::")[0]}
              name={pos.name}
              accentColor={accentColor}
            />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-medium leading-tight text-foreground sm:text-[14px]">{pos.name}</p>
            <p className="mt-0.5 truncate text-[12px] leading-tight text-subtle tabular-nums">
              {pos.ticker} · {pos.envelopeLabel || pos.envelope}
            </p>
          </div>
        </div>

        <span className="hidden shrink-0 items-center gap-1.5 text-[12px] font-medium text-subtle tabular-nums sm:flex lg:hidden xl:flex">
          <span>{weight} %</span>
          <MiniProgressRing percentage={weight} color={accentColor} size={13} />
        </span>
      </div>
      )}

      {isDetail && unitPriceLabel && (
        <p className="-mb-1 text-[12px] text-subtle">{unitPriceLabel}</p>
      )}

      {/* Valeur et variation sur la période, mises à jour au survol */}
      <div
        className={
          isDetail
            ? "flex shrink-0 items-baseline justify-between gap-2"
            : "order-2 flex shrink-0 flex-col items-end gap-1 sm:order-none sm:flex-row sm:items-baseline sm:justify-between sm:gap-2"
        }
      >
        <p
          className={`whitespace-nowrap font-serif font-semibold leading-none tracking-tight text-foreground tabular-nums ${
            isDetail ? "text-[28px]" : "text-[17px] sm:text-[28px] lg:text-[21px] xl:text-[28px]"
          }`}
        >
          {formatValue(shownValue)}
        </p>
        <span className="inline-flex min-w-0 items-center gap-1 text-[12px] font-medium leading-none tabular-nums">
          <span className="inline-flex items-center gap-1 whitespace-nowrap" style={{ color: perfColor }}>
            <TrendTriangle direction={isPositive ? "up" : "down"} className="h-[7px] w-[7px]" />
            <span>{formatPercent(Math.abs(changePct), 1)}</span>
          </span>
          <span
            className={`truncate font-normal text-subtle ${isDetail ? "inline" : "hidden sm:inline lg:hidden xl:inline"}`}
          >
            · {caption}
          </span>
        </span>
      </div>

      {/* Courbe : occupe la hauteur restante, se parcourt au survol */}
      <div
        ref={chartRef}
        className={
          isDetail
            ? "relative h-[170px] w-full shrink-0"
            : "relative order-1 h-[30px] w-[56px] shrink-0 sm:order-none sm:h-auto sm:w-full sm:flex-1 sm:min-h-[44px]"
        }
      >
        <motion.div key={animKey} {...CHART_SWEEP_CLIP} initial={entry ? CHART_SWEEP_CLIP.initial : false} className="absolute inset-0">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="h-full w-full overflow-visible"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id={gradId} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2={height}>
                <stop offset="0%" stopColor={perfColor} stopOpacity={0.22} />
                <stop offset="100%" stopColor={perfColor} stopOpacity={0} />
              </linearGradient>
            </defs>

            {/* Ouverture : clôture de la veille en 1 jour, début de période sinon */}
            <ChartReferenceLine y={yOf(baseline)} x1={0} x2={width} opacity={0.2} />

            <SplitPath
              d={areaPath}
              cursorX={cursorX}
              width={width}
              height={height}
              fill={`url(#${gradId})`}
              dimColor="transparent"
              morph
            />
            <SplitPath
              d={linePath}
              cursorX={cursorX}
              width={width}
              height={height}
              stroke={perfColor}
              strokeWidth={1.75}
              morph
            />

            {focus && (activeIdx !== null || range === "1d") && (
              <ChartCursorDot x={focus.x} y={focus.y} color={perfColor} size="sm" />
            )}

            <rect
              x={0}
              y={0}
              width={width}
              height={height}
              fill="transparent"
              className="cursor-crosshair"
              {...scrub.bind}
            />
          </svg>
        </motion.div>
      </div>

      {/* La fiche nomme la ligne pointillée, sinon on ne sait pas à quoi la courbe se compare */}
      {isDetail && hasDates && (
        <div className="flex items-center gap-2 text-[12px] text-subtle tabular-nums">
          <svg width="16" height="4" aria-hidden="true" className="shrink-0">
            <ChartReferenceLine y={2} x1={1} x2={15} opacity={0.5} />
          </svg>
          <span>{REFERENCE_LABEL[range]}</span>
          <span className="ml-auto text-muted-foreground">{formatValue(baseline)}</span>
        </div>
      )}
    </article>
  );
}
