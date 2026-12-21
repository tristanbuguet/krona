"use client";

import { RefObject, useLayoutEffect } from "react";
import { anchoredOrigin, triggerCenterX } from "@/lib/chartMotion";

/** Position dans la page d'après la mise en page, sans les transformations en cours. */
function layoutLeft(el: HTMLElement) {
  let left = 0;
  let node: HTMLElement | null = el;
  while (node) {
    left += node.offsetLeft;
    node = node.offsetParent as HTMLElement | null;
  }
  return left;
}

/**
 * Fait grossir un menu flottant (placé sous son bouton) depuis le centre de ce bouton.
 * L'origine est posée directement sur l'élément : ne pas passer de transformOrigin en style.
 */
export function useAnchoredOrigin(
  menuRef: RefObject<HTMLElement | null>,
  active: boolean,
  getTrigger: () => HTMLElement | null | undefined,
) {
  useLayoutEffect(() => {
    if (!active) return;
    const menu = menuRef.current;
    const trigger = getTrigger();
    if (!menu || !trigger) return;
    const originX = triggerCenterX(
      layoutLeft(trigger),
      trigger.offsetWidth,
      layoutLeft(menu),
      menu.offsetWidth,
    );
    menu.style.transformOrigin = anchoredOrigin(originX, "bottom");
    // getTrigger peut changer à chaque rendu : seule l'ouverture compte.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, menuRef]);
}
