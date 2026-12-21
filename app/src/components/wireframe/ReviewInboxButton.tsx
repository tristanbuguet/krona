"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Inbox } from "lucide-react";
import { Modal, MODAL_SECTION_CLASS } from "@/components/ui/Modal";
import { useIsPhone } from "@/components/ui/useIsPhone";
import { useAnchoredOrigin } from "@/components/ui/useAnchoredOrigin";
import { Dropdown, type DropdownOption } from "@/components/ui/Dropdown";
import { CHART_EASE, POPOVER_MOTION } from "@/lib/chartMotion";
import { CloseButton } from "@/components/ui/CloseButton";
import { useFinance } from "@/components/FinanceProvider";
import { useSettings } from "@/components/SettingsProvider";
import {
  CATEGORIES,
  EXPENSE_CATEGORY_KEYS,
  INCOME_CATEGORY_KEYS,
  type CategoryKey,
} from "@/lib/categories";
import { formatDayShort } from "@/lib/format";
import { getEffectiveExclusionRules } from "@/lib/settings";
import { buildReviewInbox, classificationScope } from "@/lib/reviewInbox";

function toOption(key: CategoryKey): DropdownOption<CategoryKey> {
  return { value: key, label: CATEGORIES[key].label, dot: CATEGORIES[key].color };
}

/** Une dépense se range dans une catégorie de dépense ; un crédit d'abord dans les revenus. */
const EXPENSE_OPTIONS = EXPENSE_CATEGORY_KEYS.map(toOption);
const CREDIT_OPTIONS = [...INCOME_CATEGORY_KEYS, ...EXPENSE_CATEGORY_KEYS].map(toOption);

/**
 * Boîte « À classer » : icône de la barre du haut (visible seulement s'il reste quelque chose)
 * et petit menu accroché dessous, comme celui de BoursoBank. Chaque ligne a, à droite, le choix
 * de la catégorie : une fois choisie, la ligne quitte la liste.
 */
export function ReviewInboxButton() {
  const titleId = useId();
  const { settings } = useSettings();
  const { transactions, currentMonthKey, referenceDateIso, updateOperation, isLoading } = useFinance();
  const [open, setOpen] = useState(false);
  const [openRowId, setOpenRowId] = useState<string | null>(null);
  const isPhone = useIsPhone();
  const menuRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  // Le menu sort du bouton « À classer ».
  useAnchoredOrigin(menuRef, open && !isPhone, () => buttonRef.current);

  // Clic extérieur ou Échap ferment le menu (un menu de catégorie ouvert garde Échap pour lui).
  useEffect(() => {
    if (!open || isPhone) return;
    function handleClickOutside(event: MouseEvent | TouchEvent) {
      const target = event.target as HTMLElement | null;
      if (!target || menuRef.current?.contains(target)) return;
      if (target.closest("[data-review-inbox-button], [data-dropdown-menu]")) return;
      setOpen(false);
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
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
  }, [open, isPhone]);

  const items = useMemo(
    () =>
      buildReviewInbox(
        transactions,
        getEffectiveExclusionRules(settings),
        currentMonthKey,
        referenceDateIso
      ),
    [transactions, settings, currentMonthKey, referenceDateIso]
  );

  const count = items.length;
  if (isLoading || (count === 0 && !open)) return null;

  function close() {
    setOpenRowId(null);
    setOpen(false);
  }

  const content = (
    <>
      {/* En-tête, comme le menu BoursoBank */}
      <div className="flex items-center justify-between gap-2.5 px-0.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] bg-control text-foreground"
          >
            <Inbox className="h-4 w-4 stroke-[1.75]" />
          </span>
          <span className="min-w-0">
            <span id={titleId} className="block truncate text-[14px] font-semibold tracking-tight text-foreground">
              À classer
            </span>
            <span className="block truncate text-[12px] text-subtle tabular-nums">
              {count > 0
                ? `${count} opération${count > 1 ? "s" : ""} · 3 derniers mois`
                : "Tout est classé"}
            </span>
          </span>
        </div>
        <CloseButton onClick={close} aria-label="Fermer la liste à classer" />
      </div>

      {count === 0 ? (
        <p className={`${MODAL_SECTION_CLASS} px-4 py-6 text-center text-[12px] text-subtle`}>
          Plus rien à classer. Les prochaines opérations non reconnues arriveront ici.
        </p>
      ) : (
        <ul
          className={`${MODAL_SECTION_CLASS} flex max-h-[min(60vh,420px)] flex-col overflow-y-auto overscroll-contain no-scrollbar divide-y divide-white/[0.06]`}
        >
          <AnimatePresence initial={false}>
            {items.map(({ operation: op }) => {
              return (
                <motion.li
                  key={op.id}
                  layout
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.2, ease: CHART_EASE }}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] text-foreground">{op.merchant}</span>
                    <span className="block text-[12px] text-subtle tabular-nums">
                      {formatDayShort(op.dateIso)}
                    </span>
                  </span>
                  <Dropdown
                    ariaLabel={`Catégorie de ${op.merchant}`}
                    options={op.amount > 0 ? CREDIT_OPTIONS : EXPENSE_OPTIONS}
                    value={op.categoryKey}
                    triggerLabel={op.categoryKey === "autre" ? "Choisir" : undefined}
                    isOpen={openRowId === op.id}
                    onOpenChange={(next) => setOpenRowId(next ? op.id : null)}
                    onChange={(categoryKey) => {
                      setOpenRowId(null);
                      if (categoryKey === op.categoryKey) return;
                      updateOperation(
                        op.id,
                        { merchant: op.merchant, categoryKey },
                        { scope: classificationScope(op, categoryKey) }
                      );
                    }}
                    className="shrink-0"
                  />
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}
    </>
  );

  return (
    <div className="relative">
      <button
        ref={buttonRef}
        type="button"
        data-review-inbox-button
        onClick={() => (open ? close() : setOpen(true))}
        aria-label={`${count} opération${count > 1 ? "s" : ""} à classer`}
        aria-expanded={open}
        title="À classer"
        className={`relative flex h-[36px] w-[36px] shrink-0 items-center justify-center rounded-[8px] text-muted-foreground transition-colors duration-200 hover:bg-control-hover hover:text-foreground active:scale-[0.98] cursor-pointer ${
          open ? "bg-control-hover text-foreground" : "bg-control"
        }`}
      >
        <Inbox className="h-4 w-4 stroke-[1.75]" />
        {count > 0 && (
          <span
            aria-hidden="true"
            className="absolute -right-1 -top-1 flex h-[16px] min-w-[16px] items-center justify-center rounded-full bg-negative px-1 text-[12px] font-semibold leading-none text-background tabular-nums"
          >
            {count > 99 ? "99+" : count}
          </span>
        )}
      </button>

      {isPhone ? (
        <Modal open={open} onClose={close} ariaLabelledBy={titleId}>
          <div className="flex flex-col gap-3">{content}</div>
        </Modal>
      ) : (
        <AnimatePresence>
          {open && (
            <motion.div
              ref={menuRef}
              role="dialog"
              aria-labelledby={titleId}
              {...POPOVER_MOTION}
              className="absolute right-0 top-full z-50 mt-2 flex w-[340px] flex-col gap-3 overflow-hidden rounded-[18px] border border-track bg-field/95 p-3.5 backdrop-blur-2xl shadow-[0_24px_48px_-12px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,255,255,0.06)]"
            >
              {content}
            </motion.div>
          )}
        </AnimatePresence>
      )}
    </div>
  );
}
