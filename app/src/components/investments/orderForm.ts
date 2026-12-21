/** Constantes et utilitaires du formulaire d'ordre (options, dates, frais, positionnement des popovers). */
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import type { InvestmentAssetClass, InvestmentEnvelope, InvestmentOrderType } from "@/lib/types";
import { triggerCenterX } from "@/lib/chartMotion";

export interface OrderAssetPrefill {
  symbol: string;
  name: string;
  isin?: string;
  exchange: string;
  currency: string;
  assetClass: InvestmentAssetClass;
  defaultEnvelope: InvestmentEnvelope;
  peaEligible?: boolean;
}

export type SearchOption = OrderAssetPrefill;

export type OpenPopover = "envelope" | "assetClass" | "date" | null;

export const ENVELOPE_OPTIONS: Array<{ value: InvestmentEnvelope; label: string }> = [
  { value: "PEA", label: "PEA BoursoBank" },
  { value: "CTO", label: "Trade Republic (CTO)" },
  { value: "Or & Matières", label: "Or & Matières" },
  { value: "Assurance Vie", label: "Assurance Vie" },
  { value: "Crypto", label: "Crypto" },
  { value: "Autre", label: "Autre" },
];

export const ASSET_CLASS_OPTIONS: Array<{ value: InvestmentAssetClass; label: string }> = [
  { value: "ETF", label: "ETF" },
  { value: "Action", label: "Action" },
  { value: "Or & Matières", label: "Or & Matières" },
  { value: "Crypto", label: "Crypto" },
  { value: "Autre", label: "Autre" },
];

export const WEEKDAY_LABELS = ["L", "M", "M", "J", "V", "S", "D"] as const;

export const MONTHS_SHORT_FR = [
  "janv.",
  "fév.",
  "mars",
  "avr.",
  "mai",
  "juin",
  "juil.",
  "août",
  "sept.",
  "oct.",
  "nov.",
  "déc.",
] as const;

export const MONTHS_LONG_FR = [
  "Janvier",
  "Février",
  "Mars",
  "Avril",
  "Mai",
  "Juin",
  "Juillet",
  "Août",
  "Septembre",
  "Octobre",
  "Novembre",
  "Décembre",
] as const;

export const INPUT_CLASS =
  "h-[36px] w-full rounded-[8px] border border-transparent bg-control px-3 py-1.5 text-[13px] text-foreground placeholder:text-faint transition-colors duration-150 focus:border-line-strong focus:outline-none";

export { MODAL_SECTION_CLASS as SUBCARD_CLASS } from "@/components/ui/Modal";

export function isBoursoMarketsEtf(
  asset: Pick<SearchOption, "symbol" | "name" | "assetClass"> | null,
  assetClass: InvestmentAssetClass
): boolean {
  if (!asset || assetClass !== "ETF") return false;
  const sym = asset.symbol.trim().toUpperCase();
  const lowerName = asset.name.toLowerCase();
  return (
    sym === "WPEA.PA" ||
    sym === "SPEA.PA" ||
    sym === "EPEA.PA" ||
    (sym.endsWith(".PA") &&
      (lowerName.includes("ishares") || lowerName.includes("boursomarkets")))
  );
}

export function computeAutomaticFeesEur(params: {
  orderType: InvestmentOrderType;
  envelope: InvestmentEnvelope;
  asset: SearchOption | null;
  assetClass: InvestmentAssetClass;
  grossAmountEur: number;
}): number {
  const { orderType, envelope, asset, assetClass, grossAmountEur } = params;
  if (orderType === "dividend") return 0;
  if (envelope === "CTO") return 1;
  if (envelope === "PEA") {
    if (isBoursoMarketsEtf(asset, assetClass)) return 0;
    if (grossAmountEur > 0) {
      return Math.round(grossAmountEur * 0.005 * 100) / 100;
    }
    return 0;
  }
  return 0;
}

export function stopInputKeyPropagation(e: ReactKeyboardEvent<HTMLInputElement>) {
  if (e.key !== "Escape") {
    e.stopPropagation();
  }
}

export function formatEnvelopeShort(envelope: InvestmentEnvelope): string {
  if (envelope === "CTO") return "Trade Republic";
  if (envelope === "PEA") return "PEA";
  return envelope;
}

export function formatOrderDateLabel(dateIso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso);
  if (!match) return dateIso;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!Number.isFinite(year) || month < 1 || month > 12 || day < 1 || day > 31) {
    return dateIso;
  }
  return `${day} ${MONTHS_SHORT_FR[month - 1]} ${year}`;
}

export interface FloatingCoords {
  top: number;
  left: number;
  width: number;
  placement: "top" | "bottom";
  /** Centre du bouton, en px depuis le bord gauche du menu : origine de son grossissement. */
  originX: number;
}

export function computeAnchoredRect(
  triggerEl: HTMLElement,
  desiredWidth: number,
  estimatedHeight: number,
  alignRight: boolean = false
): FloatingCoords {
  const rect = triggerEl.getBoundingClientRect();
  const pad = 12;
  const gap = 6;
  const width = Math.min(desiredWidth, window.innerWidth - pad * 2);
  const spaceBelow = window.innerHeight - rect.bottom - pad;
  const spaceAbove = rect.top - pad;

  let placement: "top" | "bottom" = "bottom";
  let top = rect.bottom + gap;
  if (spaceBelow < estimatedHeight + gap && spaceAbove > spaceBelow) {
    placement = "top";
    top = Math.max(pad, rect.top - estimatedHeight - gap);
  } else {
    top = Math.min(rect.bottom + gap, Math.max(pad, window.innerHeight - estimatedHeight - pad));
  }

  const rawLeft = alignRight ? rect.right - width : rect.left;
  const maxLeft = Math.max(pad, window.innerWidth - width - pad);
  const left = Math.max(pad, Math.min(rawLeft, maxLeft));

  return {
    top: Math.round(top),
    left: Math.round(left),
    width: Math.round(width),
    placement,
    originX: triggerCenterX(rect.left, rect.width, left, width),
  };
}
