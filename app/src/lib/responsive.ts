/**
 * Rangée de cartes KPI : grille à partir de la tablette ; sur téléphone, carrousel qu'on fait
 * glisser au pouce (une carte et le bord de la suivante visibles, calage carte par carte).
 * La marge négative laisse les cartes défiler jusqu'au bord de l'écran.
 */
export const KPI_ROW_CLASS =
  "-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain px-4 scroll-px-4 scrollbar-none " +
  "[&>*]:w-[86%] [&>*]:shrink-0 [&>*]:snap-start " +
  "sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-4 sm:overflow-visible sm:px-0 sm:[&>*]:w-auto";

/**
 * Hauteur des grandes cartes du portefeuille sur ordinateur : celle de Cashflow et Principales
 * catégories sur l'accueil. À garder en phase avec `CARD_MIN_H.chart` (ui/Skeleton).
 */
export const CHART_CARD_H = "lg:h-[471px]";
