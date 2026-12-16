"use client";

import {
  FormEvent,
  KeyboardEvent as ReactKeyboardEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import {
  Modal,
  MODAL_BUTTON_PRIMARY_CLASS,
  MODAL_BUTTON_SECONDARY_CLASS,
} from "@/components/ui/Modal";
import { CloseButton } from "@/components/ui/CloseButton";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { POPOVER_MOTION } from "@/lib/chartMotion";
import { formatEuro } from "@/lib/format";
import type { MarketQuote } from "@/lib/investmentCalculations";
import { QUICK_ADD_PRESETS, findCatalogAssetBySymbol } from "@/lib/marketCatalog";
import {
  isDcaContribution,
  type InvestmentAssetClass,
  type InvestmentEnvelope,
  type InvestmentOrder,
  type InvestmentOrderKind,
  type InvestmentOrderType,
} from "@/lib/types";
import { useSettings } from "@/components/SettingsProvider";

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

type SearchOption = OrderAssetPrefill;

type ModalTab = "new" | "history";
type OpenPopover = "envelope" | "assetClass" | "date" | null;

const ENVELOPE_OPTIONS: Array<{ value: InvestmentEnvelope; label: string }> = [
  { value: "PEA", label: "PEA BoursoBank" },
  { value: "CTO", label: "Trade Republic (CTO)" },
  { value: "Or & Matières", label: "Or & Matières" },
  { value: "Assurance Vie", label: "Assurance Vie" },
  { value: "Crypto", label: "Crypto" },
  { value: "Autre", label: "Autre" },
];

const ASSET_CLASS_OPTIONS: Array<{ value: InvestmentAssetClass; label: string }> = [
  { value: "ETF", label: "ETF" },
  { value: "Action", label: "Action" },
  { value: "Or & Matières", label: "Or & Matières" },
  { value: "Crypto", label: "Crypto" },
  { value: "Autre", label: "Autre" },
];

const WEEKDAY_LABELS = ["L", "M", "M", "J", "V", "S", "D"] as const;

const MONTHS_SHORT_FR = [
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

const MONTHS_LONG_FR = [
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

const INPUT_CLASS =
  "h-[36px] w-full rounded-[8px] border border-[#2b2b2d] bg-[#121214] px-3 py-1.5 text-[13px] text-[#f5f5f5] placeholder:text-[#6f6f75] transition-colors duration-150 focus:border-[#4b4b52] focus:outline-none";

const SUBCARD_CLASS =
  "rounded-[14px] border border-[#2b2b2d] bg-[#17171a] overflow-hidden";

function isBoursoMarketsEtf(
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

function computeAutomaticFeesEur(params: {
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

function stopInputKeyPropagation(e: ReactKeyboardEvent<HTMLInputElement>) {
  if (e.key !== "Escape") {
    e.stopPropagation();
  }
}

function formatEnvelopeShort(envelope: InvestmentEnvelope): string {
  if (envelope === "CTO") return "Trade Republic";
  if (envelope === "PEA") return "PEA";
  return envelope;
}

function formatOrderDateLabel(dateIso: string): string {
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

interface FloatingCoords {
  top: number;
  left: number;
  width: number;
  placement: "top" | "bottom";
}

function computeAnchoredRect(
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
  };
}

interface KronaDropdownProps<T extends string> {
  label: string;
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  isOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
  onChange: (value: T) => void;
}

function KronaDropdown<T extends string>({
  label,
  options,
  value,
  isOpen,
  onToggle,
  onClose,
  onChange,
}: KronaDropdownProps<T>) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<FloatingCoords | null>(null);

  const selectedLabel =
    options.find((opt) => opt.value === value)?.label ?? value;

  const updateCoords = useCallback(() => {
    if (!triggerRef.current) return;
    const estH = Math.min(240, options.length * 36 + 10);
    const triggerW = triggerRef.current.getBoundingClientRect().width;
    setCoords(computeAnchoredRect(triggerRef.current, Math.max(triggerW, 184), estH));
  }, [options.length]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    updateCoords();
    window.addEventListener("resize", updateCoords);
    return () => window.removeEventListener("resize", updateCoords);
  }, [isOpen, updateCoords]);

  useEffect(() => {
    if (!isOpen) return;

    function handleOutside(event: MouseEvent | TouchEvent) {
      const target = event.target as Node | null;
      if (
        target &&
        !triggerRef.current?.contains(target) &&
        !menuRef.current?.contains(target)
      ) {
        onClose();
      }
    }

    function handleEscape(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") {
        event.stopImmediatePropagation();
        onClose();
      }
    }

    const timer = window.setTimeout(() => {
      document.addEventListener("mousedown", handleOutside);
      document.addEventListener("touchstart", handleOutside);
      document.addEventListener("keydown", handleEscape, true);
    }, 10);

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("touchstart", handleOutside);
      document.removeEventListener("keydown", handleEscape, true);
    };
  }, [isOpen, onClose]);

  return (
    <div className="space-y-1">
      <span className="block text-[11.5px] text-[#8e8e92]">{label}</span>
      <button
        ref={triggerRef}
        type="button"
        onClick={onToggle}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={label}
        className="flex h-[36px] w-full items-center justify-between gap-2 rounded-[8px] border border-[#2b2b2d] bg-[#121214] px-3 text-[13px] font-medium text-[#f5f5f5] transition-colors duration-150 hover:border-[#3c3c42] focus:border-[#4b4b52] focus:outline-none active:scale-[0.98] cursor-pointer"
      >
        <span className="whitespace-nowrap">{selectedLabel}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-[#a0a0a2] stroke-[1.75] transition-transform duration-200 ${
            isOpen ? "rotate-180" : ""
          }`}
        />
      </button>

      <AnimatePresence>
        {isOpen && coords && (
          <motion.div
            ref={menuRef}
            role="listbox"
            aria-label={label}
            {...POPOVER_MOTION}
            style={{
              position: "fixed",
              top: coords.top,
              left: coords.left,
              width: coords.width,
              transformOrigin: coords.placement === "top" ? "bottom left" : "top left",
            }}
            className="z-[70] rounded-[10px] border border-[#2b2b2d] bg-[#141416] p-1 shadow-[0_20px_44px_-10px_rgba(0,0,0,0.8)]"
          >
            {options.map((opt) => {
              const isSelected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    onChange(opt.value);
                    onClose();
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-[7px] px-3 py-2 text-left text-[13px] transition-colors duration-150 cursor-pointer ${
                    isSelected
                      ? "bg-[#242428] font-medium text-[#f5f5f5]"
                      : "text-[#a0a0a2] hover:bg-[#1f1f24] hover:text-[#f5f5f5]"
                  }`}
                >
                  <span className="truncate">{opt.label}</span>
                  {isSelected && (
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#02d05c]" />
                  )}
                </button>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

interface KronaDatePickerProps {
  value: string;
  isOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
  onChange: (isoDate: string) => void;
}

function KronaDatePicker({
  value,
  isOpen,
  onToggle,
  onClose,
  onChange,
}: KronaDatePickerProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<FloatingCoords | null>(null);

  const parsedParts = useMemo(() => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (match) {
      return { year: Number(match[1]), month: Number(match[2]) - 1 };
    }
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  }, [value]);

  const [viewYear, setViewYear] = useState(parsedParts.year);
  const [viewMonth, setViewMonth] = useState(parsedParts.month);

  useEffect(() => {
    if (isOpen) {
      setViewYear(parsedParts.year);
      setViewMonth(parsedParts.month);
    }
  }, [isOpen, parsedParts.year, parsedParts.month]);

  const updateCoords = useCallback(() => {
    if (!triggerRef.current) return;
    setCoords(computeAnchoredRect(triggerRef.current, 260, 290, true));
  }, []);

  useLayoutEffect(() => {
    if (!isOpen) return;
    updateCoords();
    window.addEventListener("resize", updateCoords);
    return () => window.removeEventListener("resize", updateCoords);
  }, [isOpen, updateCoords]);

  useEffect(() => {
    if (!isOpen) return;

    function handleOutside(event: MouseEvent | TouchEvent) {
      const target = event.target as Node | null;
      if (
        target &&
        !triggerRef.current?.contains(target) &&
        !popoverRef.current?.contains(target)
      ) {
        onClose();
      }
    }

    function handleEscape(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") {
        event.stopImmediatePropagation();
        onClose();
      }
    }

    const timer = window.setTimeout(() => {
      document.addEventListener("mousedown", handleOutside);
      document.addEventListener("touchstart", handleOutside);
      document.addEventListener("keydown", handleEscape, true);
    }, 10);

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("touchstart", handleOutside);
      document.removeEventListener("keydown", handleEscape, true);
    };
  }, [isOpen, onClose]);

  const todayIso = useMemo(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }, []);

  const { leadingSlots, daysInMonth, totalCells } = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1).getDay(); // 0=Sun..6=Sat
    const offset = (firstDay + 6) % 7; // Monday-first
    const count = new Date(viewYear, viewMonth + 1, 0).getDate();
    const rows = Math.ceil((offset + count) / 7);
    return {
      leadingSlots: offset,
      daysInMonth: count,
      totalCells: rows * 7,
    };
  }, [viewYear, viewMonth]);

  function shiftMonth(delta: number) {
    const d = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  }

  return (
    <div className="space-y-1">
      <span className="block text-[11.5px] text-[#8e8e92]">Date</span>
      <button
        ref={triggerRef}
        type="button"
        onClick={onToggle}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-label="Date de l'opération"
        className="flex h-[36px] w-full items-center justify-between gap-2 rounded-[8px] border border-[#2b2b2d] bg-[#121214] px-3 text-[13px] font-medium text-[#f5f5f5] tabular-nums transition-colors duration-150 hover:border-[#3c3c42] focus:border-[#4b4b52] focus:outline-none active:scale-[0.98] cursor-pointer"
      >
        <span className="truncate">{formatOrderDateLabel(value)}</span>
        <Calendar className="h-3.5 w-3.5 shrink-0 text-[#d4d4d8] stroke-[1.75]" />
      </button>

      <AnimatePresence>
        {isOpen && coords && (
          <motion.div
            ref={popoverRef}
            role="dialog"
            aria-label="Sélectionner une date"
            {...POPOVER_MOTION}
            style={{
              position: "fixed",
              top: coords.top,
              left: coords.left,
              width: coords.width,
              transformOrigin: coords.placement === "top" ? "bottom right" : "top right",
            }}
            className="z-[70] rounded-[14px] border border-[#2b2b2d] bg-[#141416] p-3.5 shadow-[0_24px_48px_-12px_rgba(0,0,0,0.8)] select-none"
          >
            {/* Month header */}
            <div className="mb-3 flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold tracking-tight text-[#f5f5f5]">
                {MONTHS_LONG_FR[viewMonth]} {viewYear}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => shiftMonth(-1)}
                  aria-label="Mois précédent"
                  className="flex h-7 w-7 items-center justify-center rounded-[7px] bg-[#222226] text-[#a0a0a2] transition-colors duration-150 hover:bg-[#2b2b31] hover:text-[#f5f5f5] active:scale-95 cursor-pointer"
                >
                  <ChevronLeft className="h-3.5 w-3.5 stroke-[1.75]" />
                </button>
                <button
                  type="button"
                  onClick={() => shiftMonth(1)}
                  aria-label="Mois suivant"
                  className="flex h-7 w-7 items-center justify-center rounded-[7px] bg-[#222226] text-[#a0a0a2] transition-colors duration-150 hover:bg-[#2b2b31] hover:text-[#f5f5f5] active:scale-95 cursor-pointer"
                >
                  <ChevronRight className="h-3.5 w-3.5 stroke-[1.75]" />
                </button>
              </div>
            </div>

            {/* Weekday labels */}
            <div className="mb-1.5 grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-[#6f6f75]">
              {WEEKDAY_LABELS.map((lbl, idx) => (
                <span key={`${lbl}-${idx}`}>{lbl}</span>
              ))}
            </div>

            {/* Day grid */}
            <div className="grid grid-cols-7 gap-1">
              {Array.from({ length: totalCells }).map((_, cellIdx) => {
                const dayNum = cellIdx - leadingSlots + 1;
                if (dayNum < 1 || dayNum > daysInMonth) {
                  return <div key={`empty-${cellIdx}`} aria-hidden="true" className="h-8" />;
                }
                const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-${String(dayNum).padStart(2, "0")}`;
                const isSelected = iso === value;
                const isToday = iso === todayIso;

                return (
                  <button
                    key={iso}
                    type="button"
                    onClick={() => {
                      onChange(iso);
                      onClose();
                    }}
                    aria-pressed={isSelected}
                    aria-current={isToday ? "date" : undefined}
                    className="flex h-8 w-full items-center justify-center rounded-[7px] text-[12px] tabular-nums transition-colors duration-150 cursor-pointer"
                  >
                    <span
                      className={`inline-flex h-7 w-7 items-center justify-center rounded-full leading-none transition-colors duration-150 ${
                        isSelected
                          ? "bg-[#f5f5f5] font-semibold text-[#121214]"
                          : isToday
                            ? "bg-[#26262c] font-medium text-[#f5f5f5] hover:bg-[#2f2f37]"
                            : "text-[#d4d4d8] hover:bg-[#242429] hover:text-[#f5f5f5]"
                      }`}
                    >
                      {dayNum}
                    </span>
                  </button>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

interface InvestmentOrderModalProps {
  open: boolean;
  orders: InvestmentOrder[];
  quotes: Record<string, MarketQuote>;
  initialAsset?: OrderAssetPrefill | null;
  onClose: () => void;
  onAddOrder: (order: InvestmentOrder) => void;
  onUpdateOrder: (order: InvestmentOrder) => void;
  onDeleteOrder: (orderId: string) => void;
}

export function InvestmentOrderModal({
  open,
  orders,
  quotes,
  initialAsset = null,
  onClose,
  onAddOrder,
  onUpdateOrder,
  onDeleteOrder,
}: InvestmentOrderModalProps) {
  const [tab, setTab] = useState<ModalTab>("new");
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [orderType, setOrderType] = useState<InvestmentOrderType>("buy");
  // null = automatique (au-delà de 2 fois l'objectif DCA, l'achat est ponctuel).
  const [buyKind, setBuyKind] = useState<InvestmentOrderKind | null>(null);
  const { settings } = useSettings();
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchOption[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [selectedAsset, setSelectedAsset] = useState<SearchOption | null>(null);
  const [envelope, setEnvelope] = useState<InvestmentEnvelope>("PEA");
  const [assetClass, setAssetClass] = useState<InvestmentAssetClass>("ETF");
  const [orderDate, setOrderDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [inputMode, setInputMode] = useState<"amount" | "quantity">("quantity");
  const [amountInput, setAmountInput] = useState("100");
  const [quantityInput, setQuantityInput] = useState("");
  const [unitPriceInput, setUnitPriceInput] = useState("");
  const [feesInput, setFeesInput] = useState("0.00");
  const [hasManualFees, setHasManualFees] = useState(false);
  const [referencePriceEur, setReferencePriceEur] = useState<number | null>(null);
  const [isFetchingDatePrice, setIsFetchingDatePrice] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [openPopover, setOpenPopover] = useState<OpenPopover>(null);
  const wasOpenRef = useRef(false);
  const skipDatePriceFetchRef = useRef(false);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setTab("new");
      setEditingOrderId(null);
      setOrderType("buy");
      setBuyKind(null);
      setSearchQuery("");
      setOrderDate(new Date().toISOString().slice(0, 10));
      setInputMode("quantity");
      setAmountInput("100");
      setQuantityInput("");
      setFeesInput("0.00");
      setHasManualFees(false);
      setFormError(null);
      setOpenPopover(null);
      skipDatePriceFetchRef.current = false;

      if (initialAsset) {
        setSelectedAsset(initialAsset);
        setEnvelope(initialAsset.defaultEnvelope);
        setAssetClass(initialAsset.assetClass);
        const live = quotes[initialAsset.symbol]?.priceEur;
        if (typeof live === "number" && live > 0) {
          setUnitPriceInput(live.toFixed(2));
          setReferencePriceEur(live);
        } else {
          setUnitPriceInput("");
          setReferencePriceEur(null);
        }
      } else {
        setSelectedAsset(null);
        setEnvelope("PEA");
        setAssetClass("ETF");
        setUnitPriceInput("");
        setReferencePriceEur(null);
      }
    } else if (!open) {
      setOpenPopover(null);
    }
    wasOpenRef.current = open;
  }, [open, initialAsset, quotes]);

  useEffect(() => {
    if (!open || tab !== "new") return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setIsSearching(true);
      try {
        const res = await fetch(
          `/api/market/search?q=${encodeURIComponent(searchQuery.trim())}`
        );
        if (!res.ok) return;
        const json = (await res.json()) as { results?: SearchOption[] };
        if (!cancelled && Array.isArray(json.results)) {
          setSearchResults(json.results);
        }
      } catch {
        // Ignore transient network errors
      } finally {
        if (!cancelled) setIsSearching(false);
      }
    }, searchQuery.trim() ? 220 : 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery, open, tab]);

  useEffect(() => {
    if (!open || !selectedAsset || orderType === "dividend") return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(orderDate)) return;
    if (skipDatePriceFetchRef.current) {
      skipDatePriceFetchRef.current = false;
      return;
    }

    let cancelled = false;
    const fetchDatePrice = async () => {
      setIsFetchingDatePrice(true);
      try {
        const res = await fetch(
          `/api/market/price-at-date?symbol=${encodeURIComponent(selectedAsset.symbol)}&date=${encodeURIComponent(orderDate)}`
        );
        if (res.ok && !cancelled) {
          const data = (await res.json()) as {
            priceEur?: number;
          };
          if (typeof data.priceEur === "number" && data.priceEur > 0) {
            setUnitPriceInput(data.priceEur.toFixed(2));
            setReferencePriceEur(data.priceEur);
            return;
          }
        }
        const live = quotes[selectedAsset.symbol]?.priceEur;
        if (!cancelled && typeof live === "number" && live > 0) {
          setUnitPriceInput(live.toFixed(2));
          setReferencePriceEur(live);
        }
      } catch {
        const live = quotes[selectedAsset.symbol]?.priceEur;
        if (!cancelled && typeof live === "number" && live > 0) {
          setUnitPriceInput(live.toFixed(2));
          setReferencePriceEur(live);
        }
      } finally {
        if (!cancelled) setIsFetchingDatePrice(false);
      }
    };

    void fetchDatePrice();
    return () => {
      cancelled = true;
    };
  }, [open, selectedAsset, orderDate, orderType, quotes]);

  function handleStartEditOrder(ord: InvestmentOrder) {
    const cat = findCatalogAssetBySymbol(ord.symbol);
    skipDatePriceFetchRef.current = true;
    setEditingOrderId(ord.id);
    setTab("new");
    setOrderType(ord.type);
    setBuyKind(ord.kind ?? null);
    setSelectedAsset({
      symbol: ord.symbol,
      name: ord.name,
      isin: ord.isin || cat?.isin,
      exchange: cat?.exchange || (ord.symbol.endsWith(".PA") ? "Euronext Paris" : "Bourse"),
      currency: cat?.currency || "EUR",
      assetClass: ord.assetClass,
      defaultEnvelope: ord.envelope,
      peaEligible: cat?.peaEligible ?? ord.envelope === "PEA",
    });
    setEnvelope(ord.envelope);
    setAssetClass(ord.assetClass);
    setOrderDate(new Date().toISOString().slice(0, 10));
    const mode = ord.type === "dividend" ? "amount" : ord.inputMode || "quantity";
    setInputMode(mode);
    setQuantityInput(String(ord.quantity));
    setAmountInput(String(Math.round(ord.quantity * ord.unitPriceEur * 100) / 100));
    setUnitPriceInput(ord.unitPriceEur.toFixed(2));
    const live = quotes[ord.symbol]?.priceEur;
    setReferencePriceEur(typeof live === "number" && live > 0 ? live : ord.unitPriceEur);
    setFeesInput((ord.feesEur || 0).toFixed(2));
    setHasManualFees(true);
    setFormError(null);
    setOpenPopover(null);
  }

  function handleSelectAsset(option: SearchOption) {
    skipDatePriceFetchRef.current = false;
    const resolvedEnvelope: InvestmentEnvelope = option.peaEligible
      ? "PEA"
      : option.defaultEnvelope;
    setSelectedAsset(option);
    setEnvelope(resolvedEnvelope);
    setAssetClass(option.assetClass);
    setHasManualFees(false);
    setFormError(null);
    const live = quotes[option.symbol]?.priceEur;
    if (typeof live === "number" && live > 0) {
      setUnitPriceInput(live.toFixed(2));
      setReferencePriceEur(live);
    } else {
      setReferencePriceEur(null);
    }
  }

  const quickPresets = useMemo<SearchOption[]>(() => {
    return QUICK_ADD_PRESETS.map((preset) => {
      const cat = findCatalogAssetBySymbol(preset.symbol);
      return {
        symbol: preset.symbol,
        name: cat?.name || preset.label,
        isin: cat?.isin,
        exchange: cat?.exchange || "Euronext",
        currency: cat?.currency || "EUR",
        assetClass: cat?.assetClass || "ETF",
        defaultEnvelope: cat?.defaultEnvelope || "PEA",
        peaEligible: cat?.peaEligible,
      };
    });
  }, []);

  const parsedUnitPrice = Number(unitPriceInput.replace(",", "."));
  const parsedAmount = Number(amountInput.replace(",", "."));
  const parsedQty = Number(quantityInput.replace(",", "."));
  const parsedFees = Number(feesInput.replace(",", ".")) || 0;

  const grossOrderAmountEur = useMemo(() => {
    if (orderType === "dividend") {
      return Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : 0;
    }
    if (!Number.isFinite(parsedUnitPrice) || parsedUnitPrice <= 0) {
      return 0;
    }
    if (inputMode === "amount") {
      return Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : 0;
    }
    return Number.isFinite(parsedQty) && parsedQty > 0 ? parsedQty * parsedUnitPrice : 0;
  }, [orderType, inputMode, parsedUnitPrice, parsedAmount, parsedQty]);

  useEffect(() => {
    if (!open || hasManualFees) return;
    const autoFees = computeAutomaticFeesEur({
      orderType,
      envelope,
      asset: selectedAsset,
      assetClass,
      grossAmountEur: grossOrderAmountEur,
    });
    setFeesInput(autoFees.toFixed(2));
  }, [open, hasManualFees, orderType, envelope, selectedAsset, assetClass, grossOrderAmountEur]);

  const feeRuleHint = useMemo(() => {
    if (hasManualFees || orderType === "dividend") return null;
    if (envelope === "CTO") return "1,00 €";
    if (envelope === "PEA") {
      return isBoursoMarketsEtf(selectedAsset, assetClass) ? "0,00 €" : "0,50 %";
    }
    return null;
  }, [hasManualFees, orderType, envelope, selectedAsset, assetClass]);

  const computedSummary = useMemo(() => {
    if (orderType === "dividend") {
      const total = Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : 0;
      return { quantity: 1, unitPriceEur: total, totalEur: total };
    }
    if (!Number.isFinite(parsedUnitPrice) || parsedUnitPrice <= 0) {
      return { quantity: 0, unitPriceEur: 0, totalEur: 0 };
    }
    if (inputMode === "amount") {
      const amt = Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : 0;
      const qty = amt / parsedUnitPrice;
      return {
        quantity: qty,
        unitPriceEur: parsedUnitPrice,
        totalEur: amt + parsedFees,
      };
    }
    const qty = Number.isFinite(parsedQty) && parsedQty > 0 ? parsedQty : 0;
    return {
      quantity: qty,
      unitPriceEur: parsedUnitPrice,
      totalEur: qty * parsedUnitPrice + parsedFees,
    };
  }, [orderType, inputMode, parsedUnitPrice, parsedAmount, parsedQty, parsedFees]);

  const effectiveBuyKind: InvestmentOrderKind =
    buyKind ??
    (isDcaContribution(
      {
        type: "buy",
        quantity: computedSummary.quantity,
        unitPriceEur: computedSummary.unitPriceEur,
        feesEur: Number.isFinite(parsedFees) ? parsedFees : 0,
      },
      settings.monthlyDcaGoal
    )
      ? "dca"
      : "ponctuel");

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (!selectedAsset) {
      setFormError("Sélectionnez d'abord un actif ou ETF dans la liste.");
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(orderDate)) {
      setFormError("Date invalide.");
      return;
    }
    if (computedSummary.quantity <= 0 || computedSummary.unitPriceEur <= 0) {
      setFormError("Renseignez un montant ou une quantité et un prix unitaire valides.");
      return;
    }

    const order: InvestmentOrder = {
      id: editingOrderId || `ord_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      symbol: selectedAsset.symbol.toUpperCase(),
      name: selectedAsset.name,
      ...(selectedAsset.isin ? { isin: selectedAsset.isin } : {}),
      envelope,
      assetClass,
      type: orderType,
      date: orderDate,
      quantity: Math.round(computedSummary.quantity * 1e6) / 1e6,
      unitPriceEur: Math.round(computedSummary.unitPriceEur * 1e4) / 1e4,
      feesEur: Math.max(0, Math.round(parsedFees * 100) / 100),
      inputMode: orderType === "dividend" ? "amount" : inputMode,
      ...(orderType === "buy" ? { kind: effectiveBuyKind } : {}),
      updatedAt: new Date().toISOString(),
    };

    if (editingOrderId) {
      onUpdateOrder(order);
      setEditingOrderId(null);
      setTab("history");
      return;
    }

    onAddOrder(order);
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      ariaLabelledBy="investment-order-modal-title"
      maxWidthClassName="max-w-[540px]"
    >
      <div className="flex h-[585px] max-h-[calc(100dvh-4.5rem)] flex-col gap-3.5">
        <div className="flex shrink-0 items-center justify-between gap-3">
          <h2
            id="investment-order-modal-title"
            className="text-[17px] font-semibold tracking-tight text-[#f5f5f5]"
          >
            Portefeuille &amp; ordres
          </h2>
          <CloseButton onClick={onClose} aria-label="Fermer la fenêtre d'ordres" />
        </div>

        <SegmentedControl
          options={[
            { key: "new" as const, label: editingOrderId ? "Modifier l'ordre" : "Nouvel ordre" },
            { key: "history" as const, label: `Historique (${orders.length})` },
          ]}
          value={tab}
          onChange={(next) => {
            setTab(next);
            setOpenPopover(null);
            if (next === "history") {
              setEditingOrderId(null);
            }
          }}
          ariaLabel="Mode de gestion du portefeuille"
          role="tablist"
          fullWidth
          className="shrink-0"
        />

        {tab === "new" ? (
          <form
            onSubmit={handleSubmit}
            onScroll={() => {
              if (openPopover) setOpenPopover(null);
            }}
            className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-0.5 no-scrollbar"
          >
            {/* Asset picker */}
            <div className={`${SUBCARD_CLASS} shrink-0 divide-y divide-white/[0.06]`}>
              <div className="flex items-center gap-2.5 bg-[#121214]/55 px-3.5 py-2.5">
                <Search className="h-3.5 w-3.5 shrink-0 text-[#8e8e92]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={stopInputKeyPropagation}
                  placeholder="Rechercher un titre, ETF, ISIN (CW8, WPEA, AAPL…)"
                  aria-label="Rechercher un actif"
                  className="w-full bg-transparent text-[13px] text-[#f5f5f5] placeholder:text-[#6f6f75] focus:outline-none"
                />
              </div>

              {selectedAsset ? (
                <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-medium text-[#f5f5f5]">
                      {selectedAsset.name}
                    </p>
                    <p className="text-[11.5px] text-[#8e8e92] tabular-nums">
                      {selectedAsset.symbol} · {selectedAsset.exchange}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedAsset(null);
                      setReferencePriceEur(null);
                    }}
                    className={`${MODAL_BUTTON_SECONDARY_CLASS} shrink-0 border border-[#2b2b2d] bg-[#121214] !px-2.5 !py-1 !text-[11.5px] hover:bg-[#1f1f24]`}
                  >
                    Changer
                  </button>
                </div>
              ) : (
                <div className="flex max-h-36 flex-col gap-0.5 overflow-y-auto p-1.5 no-scrollbar">
                  {(searchQuery.trim() ? searchResults : quickPresets).map((item) => (
                    <button
                      key={item.symbol}
                      type="button"
                      onClick={() => handleSelectAsset(item)}
                      className="flex w-full items-center justify-between gap-2 rounded-[9px] px-2.5 py-2 text-left transition-colors duration-150 hover:bg-[#1f1f24] cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-[12.5px] font-medium text-[#f5f5f5]">
                          {item.name}
                        </p>
                        <p className="truncate text-[11px] text-[#8e8e92]">
                          {item.symbol} · {item.exchange}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-[5px] border border-[#2b2b2d] bg-[#121214] px-2 py-0.5 text-[11px] font-medium text-[#d4d4d8]">
                        {item.assetClass}
                      </span>
                    </button>
                  ))}
                  {isSearching && (
                    <p className="px-2.5 py-2 text-[12px] text-[#8e8e92]">
                      Recherche en cours…
                    </p>
                  )}
                  {!isSearching && searchQuery.trim() && searchResults.length === 0 && (
                    <p className="px-2.5 py-2 text-[12px] text-[#8e8e92]">
                      Aucun actif trouvé.
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Order parameters grouped in a Settings-aligned subcard */}
            <div className={`${SUBCARD_CLASS} shrink-0 divide-y divide-white/[0.06]`}>
              {/* Type d'opération */}
              <div className="flex items-center justify-between gap-3 px-3.5 py-3">
                <span className="text-[13px] font-medium text-[#f5f5f5]">
                  Type d&apos;opération
                </span>
                <SegmentedControl
                  options={[
                    { key: "buy" as const, label: "Achat" },
                    { key: "sell" as const, label: "Vente" },
                    { key: "dividend" as const, label: "Dividende" },
                  ]}
                  value={orderType}
                  onChange={(next) => {
                    setOrderType(next);
                    setHasManualFees(false);
                  }}
                  ariaLabel="Type d'opération"
                  variant="inset"
                />
              </div>

              {orderType === "buy" && (
                <div className="flex items-center justify-between gap-3 px-3.5 py-3">
                  <span className="text-[13px] font-medium text-[#f5f5f5]">
                    Nature de l&apos;achat
                  </span>
                  <SegmentedControl
                    options={[
                      { key: "dca" as const, label: "Programmé (DCA)" },
                      { key: "ponctuel" as const, label: "Ponctuel" },
                    ]}
                    value={effectiveBuyKind}
                    onChange={setBuyKind}
                    ariaLabel="Nature de l'achat"
                    variant="inset"
                  />
                </div>
              )}

              {/* Enveloppe + Classe + Date */}
              <div className="grid grid-cols-1 gap-2.5 p-3.5 sm:grid-cols-[1.35fr_0.85fr_1fr]">
                <KronaDropdown
                  label="Enveloppe"
                  options={ENVELOPE_OPTIONS}
                  value={envelope}
                  isOpen={openPopover === "envelope"}
                  onToggle={() =>
                    setOpenPopover((prev) => (prev === "envelope" ? null : "envelope"))
                  }
                  onClose={() => setOpenPopover(null)}
                  onChange={(next) => {
                    setEnvelope(next);
                    setHasManualFees(false);
                  }}
                />

                <KronaDropdown
                  label="Classe"
                  options={ASSET_CLASS_OPTIONS}
                  value={assetClass}
                  isOpen={openPopover === "assetClass"}
                  onToggle={() =>
                    setOpenPopover((prev) => (prev === "assetClass" ? null : "assetClass"))
                  }
                  onClose={() => setOpenPopover(null)}
                  onChange={(next) => {
                    setAssetClass(next);
                    setHasManualFees(false);
                  }}
                />

                <KronaDatePicker
                  value={orderDate}
                  isOpen={openPopover === "date"}
                  onToggle={() =>
                    setOpenPopover((prev) => (prev === "date" ? null : "date"))
                  }
                  onClose={() => setOpenPopover(null)}
                  onChange={(nextDate) => {
                    skipDatePriceFetchRef.current = false;
                    setOrderDate(nextDate);
                  }}
                />
              </div>

              {/* Saisie par + Quantité / Montant + Prix / part + Frais */}
              <div className="space-y-3 p-3.5">
                {orderType !== "dividend" && (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[13px] font-medium text-[#f5f5f5]">
                      Saisie par
                    </span>
                    <SegmentedControl
                      options={[
                        { key: "quantity" as const, label: "Quantité" },
                        { key: "amount" as const, label: "Montant €" },
                      ]}
                      value={inputMode}
                      onChange={setInputMode}
                      ariaLabel="Mode de saisie de l'ordre"
                      variant="inset"
                    />
                  </div>
                )}

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  {orderType === "dividend" || inputMode === "amount" ? (
                    <label className="space-y-1">
                      <span className="block text-[11.5px] text-[#8e8e92]">
                        {orderType === "dividend" ? "Montant reçu (€)" : "Montant investi (€)"}
                      </span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={amountInput}
                        onChange={(e) => setAmountInput(e.target.value)}
                        onKeyDown={stopInputKeyPropagation}
                        placeholder="100"
                        className={`${INPUT_CLASS} tabular-nums`}
                      />
                    </label>
                  ) : (
                    <label className="space-y-1">
                      <span className="block text-[11.5px] text-[#8e8e92]">
                        Quantité
                      </span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={quantityInput}
                        onChange={(e) => setQuantityInput(e.target.value)}
                        onKeyDown={stopInputKeyPropagation}
                        placeholder="1"
                        className={`${INPUT_CLASS} tabular-nums`}
                      />
                    </label>
                  )}

                  {orderType !== "dividend" && (
                    <>
                      <label className="space-y-1">
                        <div className="flex items-baseline justify-between gap-1.5">
                          <span className="shrink-0 text-[11.5px] text-[#8e8e92]">
                            Prix / part (€)
                          </span>
                          {(isFetchingDatePrice || referencePriceEur !== null) && (
                            <span className="truncate text-[11px] text-[#6f6f75] tabular-nums">
                              {isFetchingDatePrice
                                ? "…"
                                : formatEuro(referencePriceEur!, { decimals: 2 })}
                            </span>
                          )}
                        </div>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={unitPriceInput}
                          onChange={(e) => setUnitPriceInput(e.target.value)}
                          onKeyDown={stopInputKeyPropagation}
                          placeholder={isFetchingDatePrice ? "Chargement…" : "0,00"}
                          className={`${INPUT_CLASS} tabular-nums`}
                        />
                      </label>

                      <label className="space-y-1">
                        <div className="flex items-baseline justify-between gap-1.5">
                          <span className="shrink-0 text-[11.5px] text-[#8e8e92]">
                            Frais (€)
                          </span>
                          {feeRuleHint && (
                            <span className="truncate text-[11px] text-[#6f6f75] tabular-nums">
                              {feeRuleHint}
                            </span>
                          )}
                        </div>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={feesInput}
                          onChange={(e) => {
                            setHasManualFees(true);
                            setFeesInput(e.target.value);
                          }}
                          onKeyDown={stopInputKeyPropagation}
                          placeholder="0,00"
                          className={`${INPUT_CLASS} tabular-nums`}
                        />
                      </label>
                    </>
                  )}
                </div>
              </div>
            </div>

            {formError && (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-[8px] border border-[#ff6908]/30 bg-[#ff6908]/10 px-3 py-2 text-[12px] text-[#ffb085]"
              >
                <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[#ff6908]" />
                <span>{formError}</span>
              </div>
            )}

            <div className="flex items-center justify-between gap-3 pt-1">
              <div className="min-w-0 text-[13px] tabular-nums">
                <span className="text-[#8e8e92]">Total </span>
                <span className="font-semibold text-[#f5f5f5]">
                  {formatEuro(computedSummary.totalEur, { decimals: 2 })}
                </span>
              </div>
              <button
                type="submit"
                className={`${MODAL_BUTTON_PRIMARY_CLASS} inline-flex shrink-0 items-center gap-1.5`}
              >
                {editingOrderId ? (
                  <>
                    <Check className="h-3.5 w-3.5 stroke-[2]" />
                    <span>Mettre à jour</span>
                  </>
                ) : (
                  <>
                    <Plus className="h-3.5 w-3.5 stroke-[2]" />
                    <span>Enregistrer</span>
                  </>
                )}
              </button>
            </div>
          </form>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col">
            {orders.length === 0 ? (
              <div className="flex flex-1 items-center justify-center rounded-[14px] bg-[#17171a] px-4 text-center text-[13px] text-[#8e8e92]">
                Aucun ordre enregistré pour le moment.
              </div>
            ) : (
              <div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto rounded-[14px] bg-[#17171a] p-1.5 no-scrollbar">
                {orders.map((ord) => {
                  const total =
                    ord.type === "dividend"
                      ? ord.quantity * ord.unitPriceEur
                      : ord.quantity * ord.unitPriceEur + (ord.feesEur || 0);
                  const typeLabel =
                    ord.type === "buy" ? "Achat" : ord.type === "sell" ? "Vente" : "Dividende";
                  return (
                    <div
                      key={ord.id}
                      className="flex items-center justify-between gap-3 rounded-[9px] px-3 py-2.5 transition-colors hover:bg-[#1e1e23]"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-medium text-[#f5f5f5]">
                          {ord.name}
                        </p>
                        <p className="truncate text-[11.5px] text-[#8e8e92] tabular-nums">
                          {typeLabel} · {ord.symbol} · {formatEnvelopeShort(ord.envelope)} ·{" "}
                          {formatOrderDateLabel(ord.date)}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5 tabular-nums">
                        <span className="mr-1 text-[13px] font-medium text-[#f5f5f5]">
                          {formatEuro(total, { decimals: 2 })}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleStartEditOrder(ord)}
                          aria-label={`Modifier l'ordre ${ord.symbol}`}
                          className="flex h-7 w-7 items-center justify-center rounded-[7px] text-[#8e8e92] transition-colors hover:bg-[#26262c] hover:text-[#f5f5f5] cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5 stroke-[1.75]" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteOrder(ord.id)}
                          aria-label={`Supprimer l'ordre ${ord.symbol}`}
                          className="flex h-7 w-7 items-center justify-center rounded-[7px] text-[#8e8e92] transition-colors hover:bg-[#26262c] hover:text-[#ff6908] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5 stroke-[1.75]" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
