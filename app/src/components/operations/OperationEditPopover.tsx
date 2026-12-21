"use client";

import {
  FormEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ALL_CATEGORY_KEYS,
  CATEGORIES,
  CategoryKey,
  EXPENSE_CATEGORY_KEYS,
} from "@/lib/categories";
import { Link2 } from "lucide-react";
import { formatDayShort, formatEuro } from "@/lib/format";
import type { OperationItem } from "@/lib/financeTypes";
import { CloseButton } from "@/components/ui/CloseButton";
import { useIsPhone } from "@/components/ui/useIsPhone";
import {
  Modal,
  MODAL_BUTTON_PRIMARY_CLASS,
  MODAL_BUTTON_SECONDARY_CLASS,
  MODAL_SECTION_CLASS,
} from "@/components/ui/Modal";
import { CategoryBadgeIcon } from "@/components/home/BrandAndCategoryIcons";
import {
  CHART_DURATION,
  CHART_EASE,
  POPOVER_TRANSITION,
  anchoredOrigin,
  triggerCenterX,
} from "@/lib/chartMotion";
import { classificationScope } from "@/lib/reviewInbox";

interface OperationEditPopoverProps {
  operation: OperationItem | null;
  anchorEl: HTMLElement | null;
  similarCount?: number;
  onClose: () => void;
  onSave: (
    id: string,
    updates: { merchant: string; categoryKey: CategoryKey },
    options?: { scope?: "merchant" | "single" }
  ) => void;
}

function describeRefundSuggestion(s: NonNullable<OperationItem["refundSuggestion"]>): string {
  const date = formatDayShort(s.dateIso);
  if (s.reason === "avance") return `Compense ton virement « ${s.merchant} » du ${date}`;
  if (s.reason === "partage") return `Ta part de « ${s.merchant} » du ${date}`;
  return `Dépense « ${s.merchant} » du ${date}`;
}

interface PopoverCoords {
  top: number;
  left: number;
  width: number;
  placement: "top" | "bottom";
  /** Centre de la ligne, en px depuis le bord gauche du popover. */
  originX: number;
  shouldGlide: boolean;
}

const POPOVER_WIDTH = 256;
const VIEWPORT_PADDING = 12;
const ANCHOR_GAP = 8;

export function OperationEditPopover({
  operation,
  anchorEl,
  similarCount = 0,
  onClose,
  onSave,
}: OperationEditPopoverProps) {
  const canAutoFocus =
    typeof window !== "undefined" &&
    window.matchMedia?.("(hover: hover) and (pointer: fine)").matches === true;
  const [merchant, setMerchant] = useState("");
  const [categoryKey, setCategoryKey] = useState<CategoryKey>("courses");
  const [coords, setCoords] = useState<PopoverCoords | null>(null);
  const isSheet = useIsPhone();
  const popoverRef = useRef<HTMLDivElement>(null);
  const hasOpenedRef = useRef(false);

  useEffect(() => {
    if (operation) {
      setMerchant(operation.merchant);
      setCategoryKey(operation.categoryKey);
    } else {
      hasOpenedRef.current = false;
      setCoords(null);
    }
  }, [operation]);

  const computeCoords = useCallback(
    (allowGlide: boolean) => {
      if (!anchorEl || !operation) return;
      const anchorRect = anchorEl.getBoundingClientRect();
      const width = Math.min(
        POPOVER_WIDTH,
        window.innerWidth - VIEWPORT_PADDING * 2
      );

      const measuredH = popoverRef.current?.offsetHeight;
      const popoverH = measuredH && measuredH > 40 ? measuredH : 238;

      const spaceBelow = window.innerHeight - anchorRect.bottom - VIEWPORT_PADDING;
      const spaceAbove = anchorRect.top - VIEWPORT_PADDING;

      let placement: "top" | "bottom";
      let top: number;

      if (spaceBelow >= popoverH + ANCHOR_GAP || spaceBelow >= spaceAbove) {
        placement = "bottom";
        const maxTop = Math.max(
          VIEWPORT_PADDING,
          window.innerHeight - popoverH - VIEWPORT_PADDING
        );
        top = Math.min(anchorRect.bottom + ANCHOR_GAP, maxTop);
      } else {
        placement = "top";
        top = Math.max(
          VIEWPORT_PADDING,
          anchorRect.top - popoverH - ANCHOR_GAP
        );
      }

      const idealLeft = anchorRect.left + (anchorRect.width - width) / 2;
      const maxLeft = Math.max(
        VIEWPORT_PADDING,
        window.innerWidth - width - VIEWPORT_PADDING
      );
      const left = Math.max(VIEWPORT_PADDING, Math.min(idealLeft, maxLeft));

      setCoords({
        top: Math.round(top),
        left: Math.round(left),
        width: Math.round(width),
        placement,
        originX: triggerCenterX(anchorRect.left, anchorRect.width, Math.round(left), Math.round(width)),
        shouldGlide: allowGlide,
      });
    },
    [anchorEl, operation]
  );

  useLayoutEffect(() => {
    if (!operation || !anchorEl) return;

    const alreadyOpen = hasOpenedRef.current;
    computeCoords(alreadyOpen);
    hasOpenedRef.current = true;

    const raf = requestAnimationFrame(() => computeCoords(alreadyOpen));

    const handleReposition = () => computeCoords(false);
    const scrollContainer = anchorEl.closest(".overflow-y-auto");
    window.addEventListener("resize", handleReposition);
    scrollContainer?.addEventListener("scroll", handleReposition, {
      passive: true,
    });

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", handleReposition);
      scrollContainer?.removeEventListener("scroll", handleReposition);
    };
  }, [operation, anchorEl, computeCoords]);

  useEffect(() => {
    if (!operation) return;

    function handleClickOutside(event: MouseEvent | TouchEvent) {
      const target = event.target as HTMLElement | null;
      if (
        popoverRef.current &&
        target &&
        !popoverRef.current.contains(target) &&
        !target.closest("[data-operation-row]")
      ) {
        onClose();
      }
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      }
    }

    // 10ms desensitization so the opening row click does not immediately close it
    const timer = window.setTimeout(() => {
      document.addEventListener("mousedown", handleClickOutside);
      document.addEventListener("touchstart", handleClickOutside);
      document.addEventListener("keydown", handleKeyDown);
    }, 10);

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("touchstart", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [operation, onClose]);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!operation) return;
    const trimmed = merchant.trim();
    if (!trimmed) return;
    onSave(
      operation.id,
      { merchant: trimmed, categoryKey },
      { scope: classificationScope(operation, categoryKey) }
    );
    onClose();
  }

  function handleAttachSuggestion() {
    if (!operation?.refundSuggestion) return;
    onSave(
      operation.id,
      { merchant: merchant.trim() || operation.merchant, categoryKey: operation.refundSuggestion.categoryKey },
      { scope: "single" }
    );
    onClose();
  }

  const content = operation ? (
    <>
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <h2
          id="operation-edit-title"
          className="text-[14px] font-semibold tracking-tight text-foreground"
        >
          Modifier l&apos;opération
        </h2>
        <CloseButton onClick={onClose} />
      </div>

      <form onSubmit={handleSubmit} className="mt-2.5 flex flex-col gap-2.5">
        {/* Merchant name input (no label) */}
        <input
          type="text"
          value={merchant}
          onChange={(e) => setMerchant(e.target.value)}
          // Focus direct à la souris ; au doigt, il ferait monter le clavier par-dessus.
          autoFocus={canAutoFocus}
          aria-label="Nom de l'opération"
          placeholder="Nom de l'opération"
          className="w-full rounded-[8px] border border-transparent bg-control px-2.5 py-1.5 text-[13px] text-foreground placeholder:text-faint focus:border-line-strong focus:outline-none"
        />

        {operation.refundSuggestion ? (
          <div className={`${MODAL_SECTION_CLASS} flex flex-col gap-2 p-2.5`}>
            <div className="flex items-start gap-2">
              <Link2 size={14} strokeWidth={1.75} className="mt-0.5 shrink-0 text-muted-foreground" />
              <p className="text-[12px] leading-snug text-text-soft">
                Remboursement probable.{" "}
                <span className="text-muted-foreground">
                  {describeRefundSuggestion(operation.refundSuggestion)}
                  {" · "}
                  <span className="tabular-nums">
                    {formatEuro(operation.refundSuggestion.expenseAmount, { decimals: 2 })}
                  </span>
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={handleAttachSuggestion}
              className={`${MODAL_BUTTON_SECONDARY_CLASS} !px-2.5 !py-1.5 !text-[12px]`}
            >
              Rattacher à {CATEGORIES[operation.refundSuggestion.categoryKey].label}
            </button>
          </div>
        ) : operation.needsReview ? (
          <p className="text-[12px] leading-snug text-subtle">
            Non compté dans tes totaux tant qu&apos;il n&apos;est pas classé.
          </p>
        ) : null}

        {/* Compact 5-col category grid (9 expenses / 10 total) */}
        <div
          role="radiogroup"
          aria-label="Catégorie"
          className={`grid gap-1.5 ${isSheet ? "grid-cols-6" : "grid-cols-5"}`}
        >
          {((operation.isCredit || operation.amount > 0)
            ? ALL_CATEGORY_KEYS
            : EXPENSE_CATEGORY_KEYS
          ).map((key) => {
            const meta = CATEGORIES[key];
            const isSelected = categoryKey === key;
            return (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={isSelected}
                aria-label={meta.label}
                title={meta.label}
                onClick={() => setCategoryKey(key)}
                style={
                  isSelected
                    ? {
                        backgroundColor: `${meta.color}24`,
                      }
                    : undefined
                }
                className={`flex aspect-square items-center justify-center rounded-[8px] transition-all duration-150 active:scale-[0.95] cursor-pointer ${
                  isSelected
                    ? "shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
                    : "bg-control hover:bg-control-hover"
                }`}
              >
                <CategoryBadgeIcon
                  categoryKey={key}
                  color={meta.color}
                />
              </button>
            );
          })}
        </div>

        {/* Nom de la catégorie choisie : au toucher, il n'y a pas d'infobulle */}
        <p className="-mt-0.5 text-[12px] text-muted-foreground">
          Catégorie ·{" "}
          <span className="font-medium text-foreground">{CATEGORIES[categoryKey].label}</span>
        </p>

        {similarCount > 0 && classificationScope(operation, categoryKey) === "merchant" && (
          <p className="text-[12px] leading-snug text-subtle">
            S&apos;appliquera aussi à{" "}
            <span className="tabular-nums text-text-soft">{similarCount}</span>{" "}
            autre{similarCount > 1 ? "s" : ""} opération
            {similarCount > 1 ? "s" : ""} de ce marchand.
          </p>
        )}

        {/* Actions */}
        <div className="mt-0.5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className={`${MODAL_BUTTON_SECONDARY_CLASS} flex-1 !px-2.5 !py-1.5 !text-[12px]`}
          >
            Annuler
          </button>
          <button
            type="submit"
            disabled={merchant.trim().length === 0}
            className={`${MODAL_BUTTON_PRIMARY_CLASS} flex-1 !px-2.5 !py-1.5 !text-[12px]`}
          >
            Enregistrer
          </button>
        </div>
      </form>
    </>
  ) : null;

  // Téléphone : même feuille du bas que les autres fenêtres de Krona.
  if (isSheet) {
    return (
      <Modal
        open={Boolean(operation && anchorEl)}
        onClose={onClose}
        ariaLabelledBy="operation-edit-title"
      >
        {content}
      </Modal>
    );
  }

  return (
    <AnimatePresence>
      {operation && anchorEl && (
        <motion.div
          key="operation-edit-popover"
          ref={popoverRef}
          role="dialog"
          aria-modal="false"
          aria-labelledby="operation-edit-title"
          initial={{
            opacity: 0,
            y: coords?.placement === "top" ? 6 : -6,
            scale: 0.96,
          }}
          animate={{
            opacity: coords ? 1 : 0,
            y: 0,
            scale: 1,
            top: coords ? coords.top : 0,
            left: coords ? coords.left : 0,
          }}
          exit={{
            opacity: 0,
            y: coords?.placement === "top" ? 6 : -6,
            scale: 0.96,
          }}
          transition={{
            opacity: POPOVER_TRANSITION,
            y: POPOVER_TRANSITION,
            scale: POPOVER_TRANSITION,
            top: coords?.shouldGlide
              ? { duration: CHART_DURATION, ease: CHART_EASE }
              : { duration: 0 },
            left: coords?.shouldGlide
              ? { duration: CHART_DURATION, ease: CHART_EASE }
              : { duration: 0 },
          }}
          style={{
            width: coords ? `${coords.width}px` : `${POPOVER_WIDTH}px`,
            transformOrigin: coords
              ? anchoredOrigin(coords.originX, coords.placement)
              : "top center",
          }}
          className="fixed z-50 rounded-[18px] border border-track bg-field/95 p-3.5 backdrop-blur-2xl shadow-[0_24px_48px_-12px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,255,255,0.06)]"
        >
          {content}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
