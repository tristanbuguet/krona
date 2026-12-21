"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

/** Rebond toujours identique : même amplitude, même durée, quel que soit l'élan. */
const BOUNCE_PX = 34;
const BOUNCE_MS = 420;
/** Part de la durée pour aller au bout du débord ; le reste sert au retour. */
const BOUNCE_OUT = 0.3;
/** Silence de la molette (ms) qui marque la fin d'un geste : un geste = un seul rebond. */
const GESTURE_GAP_MS = 220;
/** Le défilement doit venir de la molette ou du trackpad dans ce délai (pas d'un saut de page). */
const USER_SCROLL_MS = 600;

const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

/** Position du rebond (0 → 1 → 0) à l'instant t (0 à 1). */
function bounceAt(t: number) {
  if (t < BOUNCE_OUT) return easeOutCubic(t / BOUNCE_OUT);
  return 1 - easeInOutCubic((t - BOUNCE_OUT) / (1 - BOUNCE_OUT));
}

/** Un élément entre la cible et le conteneur peut-il encore défiler dans ce sens ? */
function innerCanScroll(target: EventTarget | null, container: HTMLElement, deltaY: number) {
  let el = target instanceof Element ? target : null;
  while (el && el !== container) {
    const style = getComputedStyle(el);
    // Fenêtres et menus flottants : ils ne suivent pas le rebond de la page.
    if (style.position === "fixed") return true;
    if (/(auto|scroll)/.test(style.overflowY) && el.scrollHeight > el.clientHeight) {
      if (deltaY < 0 && el.scrollTop > 0) return true;
      if (deltaY > 0 && el.scrollTop + el.clientHeight < el.scrollHeight - 1) return true;
    }
    el = el.parentElement;
  }
  return false;
}

export function ScrollContainer({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [pathname]);

  // Rebond classique à la molette et au trackpad : arrivé en haut ou en bas, le contenu
  // dépasse un peu puis revient, toujours de la même façon. Un geste ne déclenche qu'un rebond,
  // même si l'élan du trackpad continue. La barre du haut, hors de ce conteneur, ne bouge pas.
  // Au toucher, c'est le rebond natif du système (voir la classe).
  useEffect(() => {
    const scroller = scrollRef.current;
    const content = contentRef.current;
    if (!scroller || !content) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let frame = 0;
    let lastEdgeWheel = 0;
    let lastWheel = 0;
    let lastTop = scroller.scrollTop;
    // Éléments collés à l'écran (liste des opérations) : ils compensent le débord et restent fixes.
    let anchors: HTMLElement[] = [];

    const apply = (offset: number) => {
      const moved = Math.abs(offset) > 0.1;
      content.style.transform = moved ? `translate3d(0, ${offset}px, 0)` : "";
      for (const el of anchors) {
        el.style.transform = moved ? `translate3d(0, ${-offset}px, 0)` : "";
      }
    };

    const bounce = (direction: 1 | -1) => {
      anchors = Array.from(content.querySelectorAll<HTMLElement>("[data-bounce-anchor]")).filter(
        (el) => getComputedStyle(el).position === "sticky"
      );
      const startedAt = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - startedAt) / BOUNCE_MS);
        apply(direction * BOUNCE_PX * bounceAt(t));
        if (t < 1) {
          frame = requestAnimationFrame(step);
        } else {
          apply(0);
          anchors = [];
          frame = 0;
        }
      };
      frame = requestAnimationFrame(step);
    };

    const tryBounce = (direction: 1 | -1) => {
      const now = performance.now();
      const newGesture = now - lastEdgeWheel > GESTURE_GAP_MS;
      lastEdgeWheel = now;
      if (newGesture && !frame) bounce(direction);
    };

    // Cas principal : un geste rapide amène la page au bord. Chrome fait défiler en douceur,
    // donc le bord est souvent atteint après les derniers événements de molette : on le
    // détecte ici, au défilement lui-même.
    const onScroll = () => {
      const top = scroller.scrollTop;
      const movingDown = top > lastTop;
      const moved = top !== lastTop;
      lastTop = top;
      if (!moved || performance.now() - lastWheel > USER_SCROLL_MS) return;
      const max = scroller.scrollHeight - scroller.clientHeight;
      if (top <= 0 && !movingDown) tryBounce(1);
      else if (top >= max - 1 && movingDown) tryBounce(-1);
    };

    // Déjà au bord et on pousse encore : rebond aussi.
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      if (event.deltaY === 0) return;
      lastWheel = performance.now();
      // Rien à faire défiler : pas de rebond.
      if (scroller.scrollHeight <= scroller.clientHeight + 1) return;

      const atTop = scroller.scrollTop <= 0;
      const atBottom = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1;
      const pushingPastTop = atTop && event.deltaY < 0;
      const pushingPastBottom = atBottom && event.deltaY > 0;
      if (!pushingPastTop && !pushingPastBottom) return;
      if (innerCanScroll(event.target, scroller, event.deltaY)) return;

      event.preventDefault();
      tryBounce(pushingPastTop ? 1 : -1);
    };

    scroller.addEventListener("wheel", onWheel, { passive: false });
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      scroller.removeEventListener("wheel", onWheel);
      scroller.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
      apply(0);
    };
  }, []);

  return (
    <div
      ref={scrollRef}
      className="flex-1 min-h-0 w-full overflow-y-auto overscroll-none pointer-coarse:overscroll-y-contain"
    >
      <div ref={contentRef}>
        {children}
      </div>
    </div>
  );
}
