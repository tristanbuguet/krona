"use client";

import { useEffect } from "react";
import { animate, type AnimationPlaybackControls } from "framer-motion";

/**
 * Deux retours tactiles communs à toute l'app, d'après « Designing Fluid Interfaces » (Apple) :
 * - l'appui : ce qu'on touche se resserre dès qu'on appuie, et revient en douceur au relâcher ;
 * - le rebond élastique, à la souris et au trackpad, au bord des zones qui défilent dans les
 *   fenêtres et les menus. Au toucher, c'est le rebond natif du système.
 * La page elle-même ne rebondit pas à la souris ni au trackpad (voir ScrollContainer).
 */
export function InteractionFeedback() {
  usePressFeedback();
  useOverscrollBounce();
  return null;
}

/* ───────────────────────────── Appui ───────────────────────────── */

const PRESSABLE =
  'button, a[href], [role="button"], [role="option"], [role="radio"], [role="tab"], [role="menuitem"], [role="switch"]';
/** Au toucher, on attend un instant : si le doigt part pour défiler, rien ne s'est resserré. */
const TOUCH_PRESS_DELAY_MS = 70;
/** Au-delà de cette marge autour de l'élément, l'appui est relâché (et repris au retour). */
const PRESS_SLOP_PX = 10;

/** Resserrement d'environ 4 px, au plus 3 % : un petit bouton et une large ligne bougent pareil. */
function pressScale(el: HTMLElement) {
  const size = Math.max(el.offsetWidth, 1);
  return Math.round(Math.max(0.97, 1 - 4 / size) * 1000) / 1000;
}

function currentScale(el: HTMLElement) {
  const value = parseFloat(getComputedStyle(el).scale);
  return Number.isFinite(value) ? value : 1;
}

function usePressFeedback() {
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    let pressed: HTMLElement | null = null;
    let pointerId: number | null = null;
    let isDown = false;
    let delay = 0;

    const setScale = (el: HTMLElement, to: number, duration: number) => {
      const from = currentScale(el);
      el.getAnimations().forEach((a) => {
        if ((a as Animation).id === "press") a.cancel();
      });
      if (to === 1 && from === 1) return;
      const anim = el.animate([{ scale: String(from) }, { scale: String(to) }], {
        duration,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        fill: to === 1 ? "none" : "forwards",
      });
      anim.id = "press";
    };

    const press = (el: HTMLElement) => {
      isDown = true;
      setScale(el, pressScale(el), 90);
    };
    const unpress = (el: HTMLElement) => {
      isDown = false;
      setScale(el, 1, 220);
    };

    const release = () => {
      window.clearTimeout(delay);
      if (pressed && isDown) unpress(pressed);
      pressed = null;
      pointerId = null;
      isDown = false;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (reduce.matches || e.button !== 0 || !(e.target instanceof Element)) return;
      const el = e.target.closest<HTMLElement>(PRESSABLE);
      if (!el || el.closest("[data-no-press]")) return;
      if (el.matches(":disabled, [aria-disabled='true']")) return;
      release();
      pressed = el;
      pointerId = e.pointerId;
      if (e.pointerType === "touch") {
        delay = window.setTimeout(() => pressed === el && press(el), TOUCH_PRESS_DELAY_MS);
      } else {
        press(el);
      }
    };

    // Glisser hors de l'élément relâche l'appui ; y revenir le reprend.
    const onPointerMove = (e: PointerEvent) => {
      if (!pressed || e.pointerId !== pointerId) return;
      const r = pressed.getBoundingClientRect();
      const inside =
        e.clientX >= r.left - PRESS_SLOP_PX &&
        e.clientX <= r.right + PRESS_SLOP_PX &&
        e.clientY >= r.top - PRESS_SLOP_PX &&
        e.clientY <= r.bottom + PRESS_SLOP_PX;
      if (inside && !isDown && e.pointerType !== "touch") press(pressed);
      else if (!inside && isDown) unpress(pressed);
    };

    const onPointerEnd = (e: PointerEvent) => {
      if (e.pointerId === pointerId) release();
    };

    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("pointermove", onPointerMove, true);
    document.addEventListener("pointerup", onPointerEnd, true);
    document.addEventListener("pointercancel", onPointerEnd, true);
    window.addEventListener("blur", release);
    return () => {
      release();
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("pointermove", onPointerMove, true);
      document.removeEventListener("pointerup", onPointerEnd, true);
      document.removeEventListener("pointercancel", onPointerEnd, true);
      window.removeEventListener("blur", release);
    };
  }, []);
}

/* ─────────────────────── Rebond au défilement ─────────────────────── */

/** Zones concernées : fenêtres, feuilles, popovers et menus déroulants. */
const BOUNCE_SCOPE = '[role="dialog"], [role="listbox"], [data-dropdown-menu]';
/** Pente du rebond : 100 px de molette au bord donnent environ 18 px de débord. */
const BOUNCE_CONSTANT = 0.2;
/** Silence de la molette (ms) après lequel la zone revient en place. */
const BOUNCE_IDLE_MS = 90;

/** Plus on pousse, moins le contenu suit : il tend vers la hauteur de la zone sans l'atteindre. */
function rubberband(distance: number, dimension: number) {
  return (distance * dimension * BOUNCE_CONSTANT) / (dimension + BOUNCE_CONSTANT * distance);
}
/** Distance poussée qui donne ce débord (inverse de rubberband). */
function unrubberband(offset: number, dimension: number) {
  return (offset * dimension) / (BOUNCE_CONSTANT * (dimension - Math.min(offset, dimension - 1)));
}

function isScroller(el: Element) {
  const { overflowY } = getComputedStyle(el);
  return /(auto|scroll)/.test(overflowY) && el.scrollHeight > el.clientHeight + 1;
}

function canScroll(el: Element, deltaY: number) {
  if (deltaY < 0) return el.scrollTop > 0;
  return el.scrollTop + el.clientHeight < el.scrollHeight - 1;
}

function useOverscrollBounce() {
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    let target: HTMLElement | null = null;
    let offset = 0;
    let idle = 0;
    let springBack: AnimationPlaybackControls | null = null;

    // Le contenu de la zone glisse ; la zone (fond, bords) reste en place.
    const apply = (el: HTMLElement, y: number) => {
      const moved = Math.abs(y) > 0.1;
      for (const child of Array.from(el.children) as HTMLElement[]) {
        if (!moved) {
          if (child.dataset.bouncing) {
            child.style.translate = "";
            delete child.dataset.bouncing;
          }
          continue;
        }
        // Un enfant déjà décalé par sa propre classe garde son décalage.
        if (!child.dataset.bouncing && getComputedStyle(child).translate !== "none") continue;
        child.dataset.bouncing = "1";
        child.style.translate = `0 ${y}px`;
      }
    };

    const settle = () => {
      const el = target;
      if (!el) return;
      springBack = animate(offset, 0, {
        type: "spring",
        bounce: 0,
        duration: 0.45,
        onUpdate: (v) => {
          offset = v;
          apply(el, v);
        },
        onComplete: () => {
          offset = 0;
          apply(el, 0);
          if (target === el) target = null;
          springBack = null;
        },
      });
    };

    const stopSpring = () => {
      springBack?.stop();
      springBack = null;
    };

    const onWheel = (e: WheelEvent) => {
      if (reduce.matches || e.ctrlKey || e.deltaY === 0) return;
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      if (!(e.target instanceof Element)) return;
      const root = e.target.closest(BOUNCE_SCOPE);
      if (!root) return;

      // Zones qui défilent sous le pointeur, de la plus proche à la fenêtre elle-même.
      const scrollers: HTMLElement[] = [];
      for (let el: Element | null = e.target; el; el = el.parentElement) {
        if (isScroller(el)) scrollers.push(el as HTMLElement);
        if (el === root) break;
      }
      if (scrollers.length === 0) return;

      const deltaY = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      // Une zone peut encore défiler dans ce sens : le défilement natif s'en charge.
      if (scrollers.some((el) => canScroll(el, deltaY))) {
        if (target && offset !== 0 && Math.sign(-deltaY) !== Math.sign(offset)) {
          window.clearTimeout(idle);
          stopSpring();
          settle();
        }
        return;
      }

      const el = scrollers[0];
      if (target && target !== el) {
        stopSpring();
        apply(target, 0);
        offset = 0;
      }
      target = el;
      stopSpring();

      const dimension = el.clientHeight;
      const pushed = offset === 0 ? 0 : Math.sign(offset) * unrubberband(Math.abs(offset), dimension);
      const next = pushed - deltaY;
      offset = Math.sign(next) * rubberband(Math.abs(next), dimension);
      apply(el, offset);

      window.clearTimeout(idle);
      idle = window.setTimeout(settle, BOUNCE_IDLE_MS);
    };

    document.addEventListener("wheel", onWheel, { passive: true, capture: true });
    return () => {
      window.clearTimeout(idle);
      stopSpring();
      if (target) apply(target, 0);
      document.removeEventListener("wheel", onWheel, { capture: true });
    };
  }, []);
}
