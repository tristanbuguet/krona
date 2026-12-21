"use client";

import { useEffect } from "react";

/**
 * Retour à l'appui commun à toute l'app, d'après « Designing Fluid Interfaces » (Apple) :
 * ce qu'on touche se resserre dès qu'on appuie, et revient en douceur au relâcher.
 */
export function InteractionFeedback() {
  usePressFeedback();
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
