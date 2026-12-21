"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { CHART_TRANSITION } from "@/lib/chartMotion";

/**
 * Pages déjà ouvertes depuis le chargement de l'app. En mémoire : vidé au rechargement,
 * ce qui garde le rendu serveur et la première hydratation identiques (tout s'anime).
 */
const seenPages = new Set<string>();

const EntryAnimationContext = createContext(true);

const INSTANT = { duration: 0 } as const;

/**
 * Animations des graphiques à l'ouverture d'une page (courbe qui se dessine, barres qui
 * poussent) : la première fois dans la session, puis plus. Une page déjà vue s'affiche
 * directement dans son état final ; seul le glissé de page (template) reste.
 *
 * La décision vaut pour toute la page, jusqu'au premier clic ou à la première touche. Pas de
 * délai : un graphique mesure sa largeur ou se monte parfois après la première image.
 * Ensuite tout s'anime à nouveau (période, 6 mois / 1 an, fiche d'une position).
 *
 * À placer dans le template, remonté à chaque changement de page.
 */
export function EntryAnimationProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [enabled, setEnabled] = useState(() => !seenPages.has(pathname));

  useEffect(() => {
    seenPages.add(pathname);
  }, [pathname]);

  useEffect(() => {
    if (enabled) return;
    const enable = () => setEnabled(true);
    // En capture : réactivé avant que l'action elle-même ne mette la page à jour.
    window.addEventListener("click", enable, true);
    window.addEventListener("keydown", enable, true);
    return () => {
      window.removeEventListener("click", enable, true);
      window.removeEventListener("keydown", enable, true);
    };
  }, [enabled]);

  return <EntryAnimationContext.Provider value={enabled}>{children}</EntryAnimationContext.Provider>;
}

/** `false` sur une page déjà vue, avant toute action : `initial={entry ? { height: 0 } : false}`. */
export function useEntryAnimation(): boolean {
  return useContext(EntryAnimationContext);
}

/**
 * Transition d'un tracé dont la géométrie suit la largeur mesurée : instantanée sur une page
 * déjà vue, sinon il s'animerait de sa largeur par défaut à sa vraie largeur.
 */
export function useChartTransition() {
  return useEntryAnimation() ? CHART_TRANSITION : INSTANT;
}
