"use client";

import {
  ReactNode,
  PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useRef,
} from "react";
import {
  AnimatePresence,
  AnimationPlaybackControls,
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from "framer-motion";
import { CHART_EASE } from "@/lib/chartMotion";
import { useIsPhone } from "./useIsPhone";

export const MODAL_BACKDROP_CLASS =
  "bg-black/28 backdrop-blur-[3px]";

export const MODAL_SURFACE_CLASS =
  "rounded-[18px] border border-line bg-surface-raised shadow-[0_24px_48px_-12px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.05)]";

/** Feuille du bas (téléphone) : bord supérieur arrondi, même matière que les fenêtres. */
export const SHEET_SURFACE_CLASS =
  "rounded-t-[18px] border-t border-line bg-surface-raised shadow-[0_-24px_48px_-12px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.05)]";

/**
 * Section encadrée d'une fenêtre (paramètres, ordre, détails) : un bloc par sujet, fin contour,
 * lignes séparées par MODAL_SECTION_DIVIDER_CLASS. C'est la seule sous-carte qui garde une bordure.
 */
export const MODAL_SECTION_CLASS = "rounded-[12px] border border-line bg-field overflow-hidden";
export const MODAL_SECTION_DIVIDER_CLASS = "divide-y divide-white/[0.06]";

/** Champ de saisie d'une fenêtre : fond de contrôle, bordure seulement au focus. */
export const MODAL_INPUT_CLASS =
  "rounded-[8px] border border-transparent bg-control px-3 py-1.5 text-[13px] text-foreground placeholder:text-faint focus:border-line-strong focus:outline-none";

export const MODAL_BUTTON_SECONDARY_CLASS =
  "rounded-[8px] bg-control px-3.5 py-2 text-[13px] font-medium text-foreground transition-colors duration-150 hover:bg-control-hover active:scale-[0.98] disabled:opacity-40 cursor-pointer";

export const MODAL_BUTTON_PRIMARY_CLASS =
  "rounded-[8px] bg-foreground px-4 py-2 text-[13px] font-medium text-background transition-opacity duration-150 hover:opacity-90 active:scale-[0.98] disabled:opacity-40 cursor-pointer";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  ariaLabelledBy?: string;
  maxWidthClassName?: string;
  children: ReactNode;
}

/**
 * Feuille du bas : réglages du geste, d'après « Designing Fluid Interfaces » (Apple).
 * - Décélération de la projection : 0.998, comme le défilement natif.
 * - Au-delà de SHEET_FLICK_VELOCITY (px/s), seul le sens du lancer décide.
 * - Sinon, la feuille se ferme si le point projeté dépasse SHEET_DISMISS_RATIO de sa hauteur
 *   (au plus SHEET_DISMISS_MAX px).
 */
const SHEET_DECELERATION = 0.998;
const SHEET_FLICK_VELOCITY = 300;
const SHEET_DISMISS_RATIO = 0.4;
const SHEET_DISMISS_MAX = 200;
/** Ressort sans rebond : la feuille se pose sans dépasser (pas de vide sous elle). */
const SHEET_SPRING = { type: "spring", bounce: 0, duration: 0.4 } as const;

/** Distance parcourue par un lancer à cette vitesse avant de s'arrêter (décélération exponentielle). */
function projectMomentum(velocity: number) {
  return ((velocity / 1000) * SHEET_DECELERATION) / (1 - SHEET_DECELERATION);
}

/** Résistance progressive au-delà du bord : plus on tire, moins la feuille suit. */
function rubberband(overshoot: number, dimension: number, constant = 0.55) {
  return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
}

/** Position verticale de la feuille en px, qu'elle soit en px ou en % de sa hauteur. */
function toPixels(value: number | string, height: number) {
  if (typeof value === "number") return value;
  const n = parseFloat(value);
  if (Number.isNaN(n)) return 0;
  return value.trim().endsWith("%") ? (n / 100) * height : n;
}

/** Part de la feuille sortie de l'écran, de 0 (posée) à 1 (cachée). */
function hiddenRatio(value: number | string, height: number) {
  const ratio =
    typeof value === "string" && value.trim().endsWith("%")
      ? parseFloat(value) / 100
      : height > 0
        ? toPixels(value, height) / height
        : 0;
  return Math.min(Math.max(Number.isNaN(ratio) ? 0 : ratio, 0), 1);
}

/**
 * Fenêtre de Krona. Sur ordinateur et tablette : centrée sur l'écran. Sur téléphone : feuille
 * qui monte du bas de l'écran, pleine largeur, qu'on ferme en la tirant vers le bas par sa
 * poignée, en touchant le fond ou avec le bouton de fermeture.
 */
export function Modal({
  open,
  onClose,
  ariaLabelledBy,
  maxWidthClassName = "max-w-lg",
  children,
}: ModalProps) {
  const isPhone = useIsPhone();

  return (
    <AnimatePresence>
      {open &&
        (isPhone ? (
          <PhoneSheet key="sheet" onClose={onClose} ariaLabelledBy={ariaLabelledBy}>
            {children}
          </PhoneSheet>
        ) : (
          <CenteredDialog
            key="dialog"
            onClose={onClose}
            ariaLabelledBy={ariaLabelledBy}
            maxWidthClassName={maxWidthClassName}
          >
            {children}
          </CenteredDialog>
        ))}
    </AnimatePresence>
  );
}

function useEscape(onEscape: () => void) {
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onEscape();
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onEscape]);
}

function CenteredDialog({
  onClose,
  ariaLabelledBy,
  maxWidthClassName,
  children,
}: Omit<ModalProps, "open">) {
  useEscape(onClose);
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18, ease: CHART_EASE }}
      onClick={onClose}
      className={`fixed inset-0 z-50 flex items-center justify-center p-4 ${MODAL_BACKDROP_CLASS}`}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby={ariaLabelledBy}
        initial={{ opacity: 0, scale: 0.97, y: 6, filter: "blur(6px)" }}
        animate={{ opacity: 1, scale: 1, y: 0, filter: "blur(0px)" }}
        exit={{ opacity: 0, scale: 0.97, y: 6, filter: "blur(6px)" }}
        transition={{ duration: 0.2, ease: CHART_EASE }}
        onClick={(e) => e.stopPropagation()}
        className={`w-full ${maxWidthClassName} p-6 ${MODAL_SURFACE_CLASS}`}
      >
        {children}
      </motion.div>
    </motion.div>
  );
}

/**
 * Feuille du bas, suivie au doigt depuis sa poignée. Au lâcher, elle garde la vitesse du doigt
 * et vise l'endroit où le lancer l'emmène. Tant qu'elle n'a pas quitté l'écran, on peut la
 * rattraper par la poignée, même pendant qu'elle se ferme ou qu'elle monte.
 */
function PhoneSheet({
  onClose,
  ariaLabelledBy,
  children,
}: Pick<ModalProps, "onClose" | "ariaLabelledBy" | "children">) {
  const reduceMotion = useReducedMotion();
  const sheetRef = useRef<HTMLDivElement>(null);
  const y = useMotionValue<number | string>(reduceMotion ? 0 : "100%");
  const backdropOpacity = useTransform(y, (v) => 1 - hiddenRatio(v, sheetHeight()));
  const animation = useRef<AnimationPlaybackControls | null>(null);
  const dismissing = useRef(false);
  const drag = useRef<{ pointerId: number; startY: number; origin: number } | null>(null);

  function sheetHeight() {
    return sheetRef.current?.offsetHeight ?? 0;
  }

  /** Arrête le mouvement en cours et fige la feuille là où elle est à l'écran. */
  function freeze() {
    animation.current?.stop();
    animation.current = null;
    y.stop();
    dismissing.current = false;
    const current = toPixels(y.get(), sheetHeight());
    y.set(current);
    return current;
  }

  const dismiss = useCallback(
    (velocity: number) => {
      if (reduceMotion) {
        onClose();
        return;
      }
      animation.current?.stop();
      y.set(toPixels(y.get(), sheetHeight()));
      dismissing.current = true;
      animation.current = animate(y, sheetHeight(), {
        ...SHEET_SPRING,
        duration: 0.35,
        velocity,
        onComplete: () => {
          if (dismissing.current) onClose();
        },
      });
    },
    [onClose, reduceMotion, y],
  );

  useEscape(useCallback(() => dismiss(0), [dismiss]));

  function settle(velocity: number) {
    const height = sheetHeight();
    const position = toPixels(y.get(), height);
    const projected = position + projectMomentum(velocity);
    const shouldClose =
      Math.abs(velocity) > SHEET_FLICK_VELOCITY
        ? velocity > 0
        : projected > Math.min(height * SHEET_DISMISS_RATIO, SHEET_DISMISS_MAX);
    if (shouldClose) {
      dismiss(velocity);
      return;
    }
    animation.current = animate(
      y,
      0,
      reduceMotion ? { duration: 0.15 } : { ...SHEET_SPRING, velocity },
    );
  }

  function handlePointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const origin = freeze();
    drag.current = { pointerId: e.pointerId, startY: e.clientY, origin };
  }

  function handlePointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const gesture = drag.current;
    if (!gesture || gesture.pointerId !== e.pointerId) return;
    const raw = gesture.origin + (e.clientY - gesture.startY);
    // Vers le bas : 1:1 avec le doigt. Vers le haut : la feuille résiste, elle est déjà posée.
    y.set(raw >= 0 ? raw : -rubberband(-raw, sheetHeight()));
  }

  function handlePointerEnd(e: ReactPointerEvent<HTMLDivElement>) {
    const gesture = drag.current;
    if (!gesture || gesture.pointerId !== e.pointerId) return;
    drag.current = null;
    // Vitesse réelle de la feuille au lâcher (0 si le doigt s'était arrêté).
    settle(e.type === "pointercancel" ? 0 : y.getVelocity());
  }

  const fade = reduceMotion ? { opacity: 0 } : {};
  return (
    <motion.div
      initial={fade}
      animate={{ opacity: 1 }}
      exit={fade}
      transition={{ duration: 0.2, ease: CHART_EASE }}
      className="fixed inset-0 z-50 flex items-end"
    >
      <motion.div
        aria-hidden="true"
        style={{ opacity: backdropOpacity }}
        onClick={() => dismiss(0)}
        className={`absolute inset-0 ${MODAL_BACKDROP_CLASS}`}
      />
      <motion.div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={ariaLabelledBy}
        style={{ y }}
        initial={reduceMotion ? false : { y: "100%" }}
        animate={reduceMotion ? undefined : { y: 0 }}
        exit={reduceMotion ? undefined : { y: "100%" }}
        transition={SHEET_SPRING}
        className={`relative flex max-h-[calc(var(--app-height,100dvh)-env(safe-area-inset-top)-16px)] w-full flex-col ${SHEET_SURFACE_CLASS}`}
      >
        {/* Poignée : on tire la feuille vers le bas pour la fermer */}
        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          className="flex shrink-0 cursor-grab touch-none justify-center pt-2.5 pb-3 active:cursor-grabbing"
        >
          <span aria-hidden="true" className="h-1 w-9 rounded-full bg-track" />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-[max(calc(env(safe-area-inset-bottom)-var(--app-bottom-gap,0px)),20px)] no-scrollbar">
          {children}
        </div>
      </motion.div>
    </motion.div>
  );
}
