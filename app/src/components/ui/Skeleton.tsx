"use client";

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";

/**
 * Hauteurs des vraies cartes (mesurées en 1440 px), partagées par les skeletons pour éviter
 * que la page saute quand les données arrivent. À garder en phase avec les cartes.
 */
export const CARD_MIN_H = {
  kpi: "sm:min-h-[218px] xl:min-h-[222px]",
  chart: "min-h-[360px] lg:min-h-[455px]",
  widget: "min-h-[300px] lg:min-h-[348px]",
  merchants: "min-h-[273px]",
  categories: "min-h-[365px]",
  pace: "min-h-[454px]",
} as const;

const CARD = "rounded-[18px] border border-line bg-surface";

export function SkeletonBlock({ className = "", style }: { className?: string; style?: CSSProperties }) {
  return <div style={style} className={`rounded-[5px] bg-control ${className}`} />;
}

export function SkeletonCard({ className = "", children }: { className?: string; children: ReactNode }) {
  return <div className={`skeleton-card ${CARD} flex flex-col ${className}`}>{children}</div>;
}

/** En-tête de carte : titre, sous-titre et contrôle à droite. */
function SkeletonHeader({ withSubtitle = true, control = "w-24" }: { withSubtitle?: boolean; control?: string }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="space-y-2">
        <SkeletonBlock className="h-5 w-40" />
        {withSubtitle && <SkeletonBlock className="h-4 w-56 bg-control/70" />}
      </div>
      <SkeletonBlock className={`h-8 ${control} rounded-[8px]`} />
    </div>
  );
}

export function SkeletonKpiCard() {
  return (
    <SkeletonCard className={`justify-between gap-5 p-5 sm:p-6 ${CARD_MIN_H.kpi}`}>
      <div className="flex h-7 items-center justify-between">
        <SkeletonBlock className="h-4 w-28" />
        <SkeletonBlock className="h-6 w-14 rounded-[5px]" />
      </div>
      <div className="space-y-2">
        <SkeletonBlock className="h-10 w-36" />
        <SkeletonBlock className="h-4 w-44 bg-control/70" />
      </div>
      <SkeletonBlock className="h-9 w-full bg-control/60" />
    </SkeletonCard>
  );
}

/** Graphique en barres (cashflow, catégories). */
export function SkeletonBarsCard({ bars = 6 }: { bars?: number }) {
  const heights = [35, 55, 45, 80, 70, 60, 50, 65];
  return (
    <SkeletonCard className={`gap-5 p-5 sm:p-7 ${CARD_MIN_H.chart}`}>
      <SkeletonHeader />
      <SkeletonBlock className="h-10 w-40" />
      <div className="flex flex-1 items-end justify-around gap-3 px-2 pb-6">
        {Array.from({ length: bars }).map((_, idx) => (
          <SkeletonBlock
            key={idx}
            className="w-8 rounded-[5px] bg-control/70"
            style={{ height: `${heights[idx % heights.length]}%` }}
          />
        ))}
      </div>
    </SkeletonCard>
  );
}

/** Courbe (évolution du portefeuille). */
export function SkeletonLineCard({
  minH = CARD_MIN_H.chart,
  withControl = true,
}: { minH?: string; withControl?: boolean } = {}) {
  return (
    <SkeletonCard className={`gap-5 p-5 sm:p-7 ${minH}`}>
      {withControl ? (
        <SkeletonHeader control="w-44" />
      ) : (
        <div className="space-y-2">
          <SkeletonBlock className="h-5 w-40" />
          <SkeletonBlock className="h-4 w-56 bg-control/70" />
        </div>
      )}
      <SkeletonBlock className="h-10 w-40" />
      <SkeletonBlock className="flex-1 w-full rounded-[12px] bg-control/50" />
    </SkeletonCard>
  );
}

/** Grille de sous-cartes (positions). */
export function SkeletonTilesCard({ tiles = 3 }: { tiles?: number }) {
  return (
    <SkeletonCard className={`gap-5 p-5 sm:p-7 ${CARD_MIN_H.chart}`}>
      <SkeletonHeader control="w-20" />
      <div className="grid flex-1 grid-cols-2 gap-3">
        {Array.from({ length: tiles }).map((_, idx) => (
          <SkeletonBlock key={idx} className="min-h-[120px] rounded-[12px] bg-control/60" />
        ))}
      </div>
    </SkeletonCard>
  );
}

/** Liste de lignes (abonnements, opérations, actualités, commerçants). */
export function SkeletonListCard({
  rows = 4,
  minH = CARD_MIN_H.widget,
  columns = 1,
  padding = "p-5 sm:p-6",
}: {
  rows?: number;
  minH?: string;
  columns?: 1 | 2;
  padding?: string;
}) {
  return (
    <SkeletonCard className={`gap-4 ${padding} ${minH}`}>
      <SkeletonHeader withSubtitle={false} control="w-20" />
      <div className={`grid flex-1 content-start gap-x-6 gap-y-3 pt-1 ${columns === 2 ? "sm:grid-cols-2" : ""}`}>
        {Array.from({ length: rows }).map((_, idx) => (
          <div key={idx} className="flex items-center gap-3">
            <SkeletonBlock className="h-9 w-9 shrink-0 rounded-[8px] bg-control/80" />
            <div className="flex-1 space-y-1.5">
              <SkeletonBlock className="h-3.5 w-3/5" />
              <SkeletonBlock className="h-3 w-2/5 bg-control/60" />
            </div>
            <SkeletonBlock className="h-4 w-14" />
          </div>
        ))}
      </div>
    </SkeletonCard>
  );
}

/** Anneau (répartition) ou graphique compact (investissement de la Home). */
export function SkeletonRingCard() {
  return (
    <SkeletonCard className={`gap-4 p-5 sm:p-6 ${CARD_MIN_H.widget}`}>
      <SkeletonHeader withSubtitle={false} control="w-28" />
      <div className="flex flex-1 items-center gap-6">
        <div className="h-36 w-36 shrink-0 rounded-full border-[14px] border-control" />
        <div className="flex-1 space-y-3">
          <SkeletonBlock className="h-4 w-full" />
          <SkeletonBlock className="h-4 w-4/5" />
        </div>
      </div>
    </SkeletonCard>
  );
}

/** Durée du dévoilement, alignée sur `skeleton-reveal` dans globals.css. */
const REVEAL_MS = 550;

/**
 * Passage du skeleton au contenu, carte par carte : le skeleton reste un instant posé sur le
 * vrai contenu, et un dernier reflet traverse chacune de ses cartes en l'effaçant de gauche
 * à droite. Si les données sont déjà là au montage,
 * le contenu arrive par un simple fondu.
 *
 * Le parent rend ce composant au même endroit pendant et après le chargement (même racine),
 * pour qu'il garde son état et sache qu'il vient du skeleton.
 */
export function SkeletonReveal({
  loading,
  skeleton,
  className = "",
  children,
}: {
  loading: boolean;
  skeleton: ReactNode;
  className?: string;
  children?: ReactNode;
}) {
  const [phase, setPhase] = useState<"skeleton" | "reveal" | "done">(loading ? "skeleton" : "done");
  const [fadeOnly] = useState(!loading);

  if (loading && phase !== "skeleton") setPhase("skeleton");
  if (!loading && phase === "skeleton") setPhase("reveal");

  useEffect(() => {
    if (phase !== "reveal") return;
    const timer = window.setTimeout(() => setPhase("done"), REVEAL_MS + 50);
    return () => window.clearTimeout(timer);
  }, [phase]);

  if (phase === "skeleton") return <>{skeleton}</>;

  const revealing = phase === "reveal";
  return (
    <div className="relative">
      <div
        className={`${className} ${revealing ? "skeleton-reveal-content" : fadeOnly ? "content-fade-in" : ""}`}
      >
        {children}
      </div>
      {revealing && (
        <div aria-hidden className="skeleton-reveal-cover pointer-events-none absolute inset-0 overflow-hidden">
          {skeleton}
        </div>
      )}
    </div>
  );
}

/** Conteneur du skeleton : le reflet de lumière traverse ses blocs en boucle. */
export function SkeletonPulse({ label, className = "", children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div className={`skeleton-shimmer ${className}`} aria-busy="true" aria-label={label}>
      {children}
    </div>
  );
}
