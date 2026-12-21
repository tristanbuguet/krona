"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { TrendTriangle } from "@/components/ui/TrendTriangle";
import { formatEuro } from "@/lib/format";
import type { AccountFilterKey, CategoryUtilizationItem, HomeComputedData } from "@/lib/financeTypes";
import { BLUR_SWAP_TRANSITION } from "@/lib/chartMotion";
import { Dropdown } from "@/components/ui/Dropdown";
import { useChartTransition, useEntryAnimation } from "@/components/ui/EntryAnimation";
import { useSettings } from "@/components/SettingsProvider";
import { buildOperationsHref } from "@/lib/operationsLink";
import { groupMosaicCategories, mosaicDeltaPct, squarify } from "@/lib/categoryMosaic";

interface TopCategoriesCardProps {
  data: HomeComputedData;
}

const OTHERS_ID = "__others__";
/** Espace entre deux tuiles, en px. */
const TILE_GAP = 6;

type TileSize = "lg" | "md" | "sm" | "xs";

function tileSize(width: number, height: number): TileSize {
  if (width >= 120 && height >= 96) return "lg";
  if (width >= 62 && height >= 56) return "md";
  if (width >= 52 && height >= 30) return "sm";
  return "xs";
}

function formatList(labels: string[]): string {
  if (labels.length <= 1) return labels.join("");
  return `${labels.slice(0, -1).join(", ")} et ${labels[labels.length - 1]}`;
}

/** Taille d'un élément qui peut apparaître après le premier rendu (ref de rappel). */
function useElementSize<T extends HTMLElement>() {
  const [el, setEl] = useState<T | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    if (!el) return;
    const update = () => setSize({ width: el.clientWidth, height: el.clientHeight });
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [el]);
  return [setEl, size] as const;
}

export function TopCategoriesCard({ data }: TopCategoriesCardProps) {
  const { settings } = useSettings();
  const entry = useEntryAnimation();
  const chartTransition = useChartTransition();
  const [account, setAccount] = useState<AccountFilterKey>("all");
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [mosaicRef, mosaicSize] = useElementSize<HTMLDivElement>();

  // Le filtre n'a de sens qu'avec au moins deux comptes qui dépensent ce mois-ci.
  const accountOptions = data.accountOptions.filter(
    (opt) => opt.key === "all" || (data.categoriesByAccount[opt.key]?.length ?? 0) > 0
  );
  const showAccountFilter = accountOptions.length > 2;
  const effectiveAccount = data.categoriesByAccount[account] ? account : "all";
  const categories = useMemo(
    () => data.categoriesByAccount[effectiveAccount] ?? [],
    [data.categoriesByAccount, effectiveAccount]
  );
  const totalSpent = categories.reduce((sum, c) => sum + c.spent, 0);

  const group = useMemo(() => groupMosaicCategories(categories), [categories]);
  const rects = useMemo(() => {
    const items = group.tiles.map((c) => ({ id: c.id as string, value: c.spent }));
    if (group.othersSpent > 0) items.push({ id: OTHERS_ID, value: group.othersSpent });
    // Disposition calculée sur la zone agrandie d'un écart, puis chaque tuile est réduite d'un écart :
    // les tuiles du bord touchent exactement le bord de la zone.
    return squarify(items, mosaicSize.width + TILE_GAP, mosaicSize.height + TILE_GAP);
  }, [group, mosaicSize.width, mosaicSize.height]);

  const byId = new Map<string, CategoryUtilizationItem>(group.tiles.map((c) => [c.id, c]));
  const othersLabels = group.others.map((c) => c.label);
  const hoveredCat = hoveredId && hoveredId !== OTHERS_ID ? byId.get(hoveredId) ?? null : null;
  const hoveredDelta = hoveredCat ? mosaicDeltaPct(hoveredCat.spent, hoveredCat.prevSpent) : null;

  const comparisonLabel =
    data.categoriesComparisonDay !== null
      ? `Comparé au ${data.categoriesComparisonDay} du mois dernier`
      : "Comparé au mois précédent";

  return (
    <section
      aria-label="Principales catégories"
      className="flex flex-col gap-5 rounded-[18px] border border-line bg-surface p-5 sm:p-6"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1 basis-[220px] space-y-1">
          <h2 className="text-[17px] font-semibold tracking-tight text-foreground">
            Principales catégories
          </h2>
          <div className="relative h-5 overflow-hidden">
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.p
                key={hoveredId ?? "default-subtitle"}
                initial={{ opacity: 0, y: 5, filter: "blur(6px)" }}
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                exit={{ opacity: 0, y: -5, filter: "blur(6px)" }}
                transition={BLUR_SWAP_TRANSITION}
                className="flex h-5 items-center gap-2 text-[14px] leading-5 whitespace-nowrap text-muted-foreground tabular-nums"
              >
                {hoveredCat ? (
                  <>
                    <span
                      aria-hidden="true"
                      style={{ backgroundColor: hoveredCat.color }}
                      className="h-2 w-2 shrink-0 rounded-full"
                    />
                    <span className="truncate">
                      <strong className="font-medium text-foreground">{hoveredCat.label}</strong>
                      {" · "}
                      {hoveredCat.percentage} % des dépenses
                      {hoveredDelta !== null &&
                        ` · ${hoveredDelta > 0 ? "+" : ""}${hoveredDelta} % sur un mois`}
                    </span>
                  </>
                ) : hoveredId === OTHERS_ID ? (
                  <span className="truncate">
                    <strong className="font-medium text-foreground">{formatList(othersLabels)}</strong>
                  </span>
                ) : (
                  <span className="truncate">Dépenses du mois, par catégorie</span>
                )}
              </motion.p>
            </AnimatePresence>
          </div>
        </div>

        {showAccountFilter && (
        <Dropdown
          ariaLabel="Filtrer par compte"
          options={accountOptions.map((opt) => ({ value: opt.key, label: opt.label }))}
          value={effectiveAccount}
          onChange={(key) => setAccount(key as AccountFilterKey)}
        />
        )}
      </div>

      {/* Mosaïque : surface de chaque tuile proportionnelle au montant */}
      {categories.length === 0 ? (
        <div className="flex flex-1 min-h-[245px] items-center justify-center rounded-[12px] border border-dashed border-line px-4 text-center text-[13px] text-subtle">
          {settings.bankConnected
            ? "Aucune dépense sur ce compte ce mois-ci."
            : "Connectez votre banque pour suivre vos dépenses par catégorie."}
        </div>
      ) : (
        <div ref={mosaicRef} className="relative flex-1 min-h-[245px] w-full">
          {rects.map((rect) => {
            const isOthers = rect.id === OTHERS_ID;
            const cat = isOthers ? null : byId.get(rect.id);
            if (!isOthers && !cat) return null;

            const width = Math.max(0, rect.width - TILE_GAP);
            const height = Math.max(0, rect.height - TILE_GAP);
            const size = tileSize(width, height);
            const spent = isOthers ? group.othersSpent : cat!.spent;
            const label = isOthers
              ? `${group.others.length} autres`
              : cat!.label;
            const delta = cat ? mosaicDeltaPct(cat.spent, cat.prevSpent) : null;
            const isHovered = hoveredId === rect.id;
            const isDimmed = hoveredId !== null && !isHovered;
            const href = isOthers
              ? buildOperationsHref({ filter: "expenses" })
              : buildOperationsHref({ category: cat!.id });
            const ariaLabel = isOthers
              ? `Voir les dépenses : ${formatList(othersLabels)}, ${formatEuro(spent)}`
              : `Voir les opérations ${cat!.label} : ${formatEuro(spent)}, ${cat!.percentage} % des dépenses`;

            return (
              <motion.div
                key={rect.id}
                initial={entry ? { opacity: 0, scale: 0.96, left: rect.x, top: rect.y, width, height } : false}
                animate={{ opacity: 1, scale: 1, left: rect.x, top: rect.y, width, height }}
                transition={chartTransition}
                className="absolute"
              >
                <Link
                  href={href}
                  aria-label={ariaLabel}
                  onMouseEnter={() => setHoveredId(rect.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onFocus={() => setHoveredId(rect.id)}
                  onBlur={() => setHoveredId(null)}
                  // Fond teinté plutôt que la couleur pleine : la carte reste lisible sans écraser la page.
                  style={
                    isOthers
                      ? undefined
                      : {
                          backgroundColor: `color-mix(in srgb, ${cat!.color} ${isHovered ? 18 : 10}%, transparent)`,
                        }
                  }
                  className={`relative flex h-full w-full flex-col justify-between overflow-hidden rounded-[12px] text-foreground tabular-nums transition-[background-color,opacity] duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 ${
                    size === "lg" ? "p-3.5" : "p-2.5"
                  } ${isOthers ? "bg-control text-muted-foreground" : ""} ${
                    isDimmed ? "opacity-60" : ""
                  }`}
                >
                  {isOthers && (
                    <span
                      aria-hidden="true"
                      className="bg-diagonal-hatch pointer-events-none absolute inset-0"
                    />
                  )}

                  {size !== "xs" && (
                    <span
                      className={`relative flex min-w-0 items-center gap-1.5 leading-tight ${
                        size === "lg" ? "text-[13px]" : size === "md" ? "text-[12px]" : "text-[12px]"
                      } ${isOthers ? "" : "text-text-soft"}`}
                    >
                      {!isOthers && (
                        <span
                          aria-hidden="true"
                          style={{ backgroundColor: cat!.color }}
                          className="h-2 w-2 shrink-0 rounded-full"
                        />
                      )}
                      <span className="truncate">{label}</span>
                    </span>
                  )}

                  {(size === "lg" || size === "md") && (
                    <span className="relative flex flex-col gap-0.5">
                      <span
                        className={`font-semibold leading-none tracking-tight ${
                          size === "lg" ? "text-[17px]" : "text-[14px]"
                        } ${isOthers ? "text-foreground" : ""}`}
                      >
                        {formatEuro(spent)}
                      </span>
                      {delta !== null && (size === "lg" || height >= 76) && (
                        <span className="mt-1 flex items-center gap-1 text-[12px] font-medium leading-none text-muted-foreground">
                          <TrendTriangle direction={delta > 0 ? "up" : "down"} className="h-[7px] w-[7px]" />
                          {Math.abs(delta)} %
                        </span>
                      )}
                    </span>
                  )}
                </Link>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* Context footer */}
      <div className="flex items-center justify-between gap-2 pt-1 text-[12px] text-muted-foreground tabular-nums">
        <span className="truncate">{comparisonLabel}</span>
        {totalSpent > 0 && (
          <span className="shrink-0 text-subtle">Total {formatEuro(totalSpent)}</span>
        )}
      </div>
    </section>
  );
}
