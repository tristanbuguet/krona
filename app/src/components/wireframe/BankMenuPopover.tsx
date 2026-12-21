"use client";

import { BlurSwap } from "@/components/ui/BlurSwap";
import { HoldToConfirmButton } from "@/components/ui/HoldToConfirmButton";
import { useEffect, useId, useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, AlertTriangle, Check, Clock, RefreshCw, Settings, Unlink } from "lucide-react";
import { formatNextRefreshLabel, formatRemainingRefreshLabel } from "@/lib/bankDeduplication";
import { BoursoBankLogo } from "@/components/home/BrandAndCategoryIcons";
import { POPOVER_MOTION } from "@/lib/chartMotion";
import { CloseButton } from "@/components/ui/CloseButton";
import { useIsPhone } from "@/components/ui/useIsPhone";
import { useAnchoredOrigin } from "@/components/ui/useAnchoredOrigin";
import {
  Modal,
  MODAL_BUTTON_PRIMARY_CLASS,
  MODAL_BUTTON_SECONDARY_CLASS,
  MODAL_SECTION_CLASS,
  MODAL_SECTION_DIVIDER_CLASS,
} from "@/components/ui/Modal";

interface BankMenuPopoverProps {
  isOpen: boolean;
  onClose: () => void;
  bankName?: string;
  accountSummary?: string;
  consentDaysLeft?: number | null;
  lastSyncTime: string;
  remainingRefreshes: number;
  refreshLimit?: number;
  nextRefreshAt?: string | null;
  isSyncing: boolean;
  syncError?: string | null;
  syncWarnings?: string[];
  /** Résultat de la synchro qui vient de finir (« 12 nouvelles opérations »), quelques secondes. */
  syncResultLabel?: string | null;
  syncResultKey?: number | null;
  onRefresh: () => void;
  onOpenSettings: () => void;
  onDisconnect: () => void;
}

export function BankMenuPopover({
  isOpen,
  onClose,
  bankName = "BoursoBank",
  accountSummary = "Compte courant · Carte Bourso",
  consentDaysLeft = null,
  lastSyncTime,
  remainingRefreshes,
  refreshLimit = 4,
  nextRefreshAt = null,
  isSyncing,
  syncError,
  syncWarnings = [],
  syncResultLabel = null,
  syncResultKey = null,
  onRefresh,
  onOpenSettings,
  onDisconnect,
}: BankMenuPopoverProps) {
  const popoverRef = useRef<HTMLDivElement>(null);
  const isPhone = useIsPhone();
  const titleId = useId();
  // Le menu sort du bouton de la banque visible (pastille sur ordinateur).
  useAnchoredOrigin(popoverRef, isOpen && !isPhone, () =>
    Array.from(
      popoverRef.current?.parentElement?.querySelectorAll<HTMLElement>("[data-bank-status-pill]") ?? [],
    ).find((el) => el.offsetWidth > 0),
  );

  useEffect(() => {
    if (!isOpen) return;

    function handleClickOutside(event: MouseEvent | TouchEvent) {
      const target = event.target as HTMLElement | null;
      if (
        popoverRef.current &&
        target &&
        !popoverRef.current.contains(target) &&
        !target.closest("[data-bank-status-pill]")
      ) {
        onClose();
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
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
  }, [isOpen, onClose]);

  const isQuotaReached = remainingRefreshes <= 0;
  const showResult = !isSyncing && Boolean(syncResultLabel);

  const content = (
    <>
      {/* Header */}
      <div className="flex items-center justify-between gap-2.5 px-0.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] bg-control text-foreground"
          >
            <BoursoBankLogo className="h-4 w-4" />
          </span>
          <span className="truncate text-[14px] font-semibold tracking-tight text-foreground">
            <span id={titleId}>{bankName}</span>
          </span>
        </div>

        <CloseButton
          onClick={onClose}
          aria-label={`Fermer le menu ${bankName}`}
        />
      </div>

      {/* État de la liaison : synchro, actualisations restantes, accès */}
      <div className={`${MODAL_SECTION_CLASS} ${MODAL_SECTION_DIVIDER_CLASS}`}>
        <div className="flex items-center gap-2 px-3 py-2.5 text-[12px] text-muted-foreground">
          <span
            aria-hidden="true"
            className={`h-1.5 w-1.5 shrink-0 rounded-full ${
              syncError
                ? "bg-negative"
                : syncWarnings.length > 0
                  ? "bg-amber-400"
                  : "bg-positive"
            }`}
          />
          <span className="truncate tabular-nums">
            {syncError
              ? `Erreur de synchro · ${lastSyncTime}`
              : syncWarnings.length > 0
                ? `Synchro partielle · ${lastSyncTime}`
                : `Liaison active · synchro ${lastSyncTime}`}
          </span>
        </div>

        <div className="flex items-center gap-2 px-3 py-2.5 text-[12px] text-subtle tabular-nums">
          <Clock
            className={`h-3 w-3 shrink-0 stroke-[2] ${
              isQuotaReached ? "text-amber-400" : "text-subtle"
            }`}
          />
          <span className="truncate">
            {formatRemainingRefreshLabel(remainingRefreshes)}
          </span>
        </div>

        <p className="truncate px-3 py-2.5 text-[12px] text-faint tabular-nums">
          {consentDaysLeft !== null && consentDaysLeft > 0
            ? `Accès valide ${consentDaysLeft} j · ${accountSummary}`
            : accountSummary}
        </p>
      </div>

      {syncError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-[8px] border border-negative/30 bg-negative/10 px-2.5 py-2 text-[12px] leading-relaxed text-negative-soft"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-negative" />
          <span>{syncError}</span>
        </div>
      )}

      {syncWarnings.length > 0 && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-[8px] border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-[12px] leading-relaxed text-amber-200"
        >
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
          <div className="space-y-0.5">
            {syncWarnings.map((warning) => (
              <p key={warning}>{warning}</p>
            ))}
          </div>
        </div>
      )}

      {/* Actions */}
      <div className="flex flex-col gap-1.5">
        <button
          type="button"
          disabled={isSyncing || isQuotaReached}
          onClick={() => {
            if (isSyncing || isQuotaReached) return;
            onRefresh();
          }}
          className={`${MODAL_BUTTON_PRIMARY_CLASS} flex w-full items-center justify-center gap-2 py-2 text-[13px] disabled:pointer-events-none`}
        >
          <BlurSwap variant="icon" swapKey={showResult ? "check" : "refresh"} className="shrink-0">
            {showResult ? (
              <Check className="h-3.5 w-3.5 shrink-0 stroke-[2.25] text-background" />
            ) : (
              <RefreshCw
                className={`h-3.5 w-3.5 shrink-0 stroke-[2] text-background ${
                  isSyncing ? "animate-spin" : ""
                }`}
              />
            )}
          </BlurSwap>
          <BlurSwap
            swapKey={isSyncing ? "sync" : showResult ? `result-${syncResultKey}` : "idle"}
            className="min-w-0"
          >
            <span className="truncate tabular-nums">
              {isSyncing
                ? "Actualisation…"
                : showResult
                  ? syncResultLabel
                  : "Actualiser les flux"}
            </span>
          </BlurSwap>
        </button>

        {isQuotaReached && (
          <p
            role="status"
            className="rounded-[8px] bg-control px-2.5 py-2 text-[12px] leading-relaxed text-subtle"
          >
            Limite de <span className="tabular-nums text-text-soft">{refreshLimit}</span> actualisations
            sur 24 h atteinte.
            {formatNextRefreshLabel(nextRefreshAt) && (
              <> {formatNextRefreshLabel(nextRefreshAt)}.</>
            )}
          </p>
        )}

        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenSettings();
          }}
          className={`${MODAL_BUTTON_SECONDARY_CLASS} flex w-full items-center justify-center gap-2 py-2 text-[13px]`}
        >
          <Settings className="h-3.5 w-3.5 shrink-0 text-muted-foreground stroke-[1.75]" />
          <span className="truncate">Paramètres bancaires</span>
        </button>

        <HoldToConfirmButton
          onConfirm={() => {
            onClose();
            onDisconnect();
          }}
          hint="Maintenir pour déconnecter"
          className="flex w-full items-center justify-center gap-2 rounded-[8px] bg-rose-500/12 px-3.5 py-2 text-[13px] font-medium text-rose-400 transition-colors duration-150 hover:bg-rose-500/20 active:scale-[0.98] cursor-pointer"
        >
          <Unlink className="h-3.5 w-3.5 shrink-0 stroke-[2]" />
          <span className="truncate">Déconnecter la banque</span>
        </HoldToConfirmButton>
      </div>
    </>
  );

  // Téléphone : le menu s'ouvre en feuille du bas, comme les autres fenêtres de Krona.
  if (isPhone) {
    return (
      <Modal open={isOpen} onClose={onClose} ariaLabelledBy={titleId}>
        <div className="flex flex-col gap-3">{content}</div>
      </Modal>
    );
  }

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          ref={popoverRef}
          role="dialog"
          aria-label={`Options du compte ${bankName}`}
          {...POPOVER_MOTION}
          className="absolute right-0 top-full z-50 mt-2 flex w-72 sm:w-[310px] flex-col gap-3 overflow-hidden rounded-[18px] border border-track bg-field/95 p-3.5 backdrop-blur-2xl shadow-[0_24px_48px_-12px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,255,255,0.06)] select-none"
        >
          {content}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
