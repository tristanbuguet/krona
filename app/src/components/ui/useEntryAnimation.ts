"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

/**
 * Pages déjà ouvertes depuis le chargement de l'app. En mémoire : vidé au rechargement,
 * ce qui garde le rendu serveur et la première hydratation identiques (tout s'anime).
 */
const seenPages = new Set<string>();

/**
 * Animations d'entrée des graphiques (courbe qui se dessine, barres qui poussent) :
 * la première fois qu'une page est ouverte dans la session, puis plus. Une page déjà vue
 * s'affiche directement dans son état final ; seul le glissé de page (template) reste.
 *
 * Renvoie `false` uniquement au premier rendu d'une page déjà vue : ensuite `true`, pour que
 * les changements (période, 6 mois / 1 an) continuent de s'animer.
 *
 *   const entry = useEntryAnimation();
 *   <motion.rect key={period} initial={entry ? { height: 0 } : false} animate={{ height }} />
 */
export function useEntryAnimation(): boolean {
  const pathname = usePathname();
  const [skipFirstRender] = useState(() => seenPages.has(pathname));
  const [settled, setSettled] = useState(false);

  useEffect(() => {
    seenPages.add(pathname);
    if (!skipFirstRender) return;
    const frame = window.requestAnimationFrame(() => setSettled(true));
    return () => window.cancelAnimationFrame(frame);
  }, [pathname, skipFirstRender]);

  return !skipFirstRender || settled;
}
