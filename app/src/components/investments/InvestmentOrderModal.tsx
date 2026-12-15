"use client";

import { FormEvent, KeyboardEvent, useEffect, useMemo, useState } from "react";
import { AlertCircle, Plus, Search, Trash2 } from "lucide-react";
import {
  Modal,
  MODAL_BUTTON_PRIMARY_CLASS,
  MODAL_BUTTON_SECONDARY_CLASS,
} from "@/components/ui/Modal";
import { CloseButton } from "@/components/ui/CloseButton";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { formatEuro } from "@/lib/format";
import type { MarketQuote } from "@/lib/investmentCalculations";
import { QUICK_ADD_PRESETS, findCatalogAssetBySymbol } from "@/lib/marketCatalog";
import type {
  InvestmentAssetClass,
  InvestmentEnvelope,
  InvestmentOrder,
  InvestmentOrderType,
} from "@/lib/types";

interface SearchOption {
  symbol: string;
  name: string;
  isin?: string;
  exchange: string;
  currency: string;
  assetClass: InvestmentAssetClass;
  defaultEnvelope: InvestmentEnvelope;
  peaEligible?: boolean;
}

type ModalTab = "new" | "history";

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
  { value: "Or & Métaux", label: "Or & Métaux" },
  { value: "Crypto", label: "Crypto" },
  { value: "Autre", label: "Autre" },
];

const INPUT_CLASS =
  "h-[34px] w-full rounded-[8px] border border-[#2b2b2d] bg-[#121214] px-3 py-1.5 text-[13px] text-[#f5f5f5] placeholder:text-[#6f6f75] focus:border-[#4b4b52] focus:outline-none";

const SUBCARD_CLASS =
  "rounded-[14px] border border-[#2b2b2d] bg-[#17171a] overflow-hidden";

function stopInputKeyPropagation(e: KeyboardEvent<HTMLInputElement | HTMLSelectElement>) {
  if (e.key !== "Escape") {
    e.stopPropagation();
  }
}

function formatEnvelopeShort(envelope: InvestmentEnvelope): string {
  if (envelope === "CTO") return "Trade Republic";
  if (envelope === "PEA") return "PEA";
  return envelope;
}

interface InvestmentOrderModalProps {
  open: boolean;
  orders: InvestmentOrder[];
  quotes: Record<string, MarketQuote>;
  onClose: () => void;
  onAddOrder: (order: InvestmentOrder) => void;
  onDeleteOrder: (orderId: string) => void;
}

export function InvestmentOrderModal({
  open,
  orders,
  quotes,
  onClose,
  onAddOrder,
  onDeleteOrder,
}: InvestmentOrderModalProps) {
  const [tab, setTab] = useState<ModalTab>("new");
  const [orderType, setOrderType] = useState<InvestmentOrderType>("buy");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchOption[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [selectedAsset, setSelectedAsset] = useState<SearchOption | null>(null);
  const [envelope, setEnvelope] = useState<InvestmentEnvelope>("PEA");
  const [assetClass, setAssetClass] = useState<InvestmentAssetClass>("ETF");
  const [orderDate, setOrderDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [inputMode, setInputMode] = useState<"amount" | "quantity">("amount");
  const [amountInput, setAmountInput] = useState("100");
  const [quantityInput, setQuantityInput] = useState("");
  const [unitPriceInput, setUnitPriceInput] = useState("");
  const [feesInput, setFeesInput] = useState("0");
  const [priceHint, setPriceHint] = useState<string | null>(null);
  const [isFetchingDatePrice, setIsFetchingDatePrice] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTab("new");
    setOrderType("buy");
    setSearchQuery("");
    setSelectedAsset(null);
    setEnvelope("PEA");
    setAssetClass("ETF");
    setOrderDate(new Date().toISOString().slice(0, 10));
    setInputMode("amount");
    setAmountInput("100");
    setQuantityInput("");
    setUnitPriceInput("");
    setFeesInput("0");
    setPriceHint(null);
    setFormError(null);
  }, [open, orders.length]);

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

    let cancelled = false;
    const fetchDatePrice = async () => {
      setIsFetchingDatePrice(true);
      setPriceHint(null);
      try {
        const res = await fetch(
          `/api/market/price-at-date?symbol=${encodeURIComponent(selectedAsset.symbol)}&date=${encodeURIComponent(orderDate)}`
        );
        if (res.ok && !cancelled) {
          const data = (await res.json()) as {
            priceEur?: number;
            resolvedDate?: string;
            nativeCurrency?: string;
          };
          if (typeof data.priceEur === "number" && data.priceEur > 0) {
            setUnitPriceInput(data.priceEur.toFixed(2));
            setPriceHint(
              `Cours du ${data.resolvedDate || orderDate} : ${formatEuro(data.priceEur, { decimals: 2 })}${
                data.nativeCurrency && data.nativeCurrency !== "EUR"
                  ? ` (converti depuis ${data.nativeCurrency})`
                  : ""
              }`
            );
            return;
          }
        }
        const live = quotes[selectedAsset.symbol]?.priceEur;
        if (!cancelled && typeof live === "number" && live > 0) {
          setUnitPriceInput(live.toFixed(2));
          setPriceHint(`Cours actuel : ${formatEuro(live, { decimals: 2 })}`);
        }
      } catch {
        const live = quotes[selectedAsset.symbol]?.priceEur;
        if (!cancelled && typeof live === "number" && live > 0) {
          setUnitPriceInput(live.toFixed(2));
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

  function handleSelectAsset(option: SearchOption) {
    setSelectedAsset(option);
    setEnvelope(option.defaultEnvelope);
    setAssetClass(option.assetClass);
    setFormError(null);
    const live = quotes[option.symbol]?.priceEur;
    if (typeof live === "number" && live > 0) {
      setUnitPriceInput(live.toFixed(2));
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
      id: `ord_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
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
      updatedAt: new Date().toISOString(),
    };

    onAddOrder(order);
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      ariaLabelledBy="investment-order-modal-title"
      maxWidthClassName="max-w-lg"
    >
      <div className="flex flex-col gap-5">
        <div className="flex items-center justify-between gap-3">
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
            { key: "new" as const, label: "Nouvel ordre" },
            { key: "history" as const, label: `Historique (${orders.length})` },
          ]}
          value={tab}
          onChange={setTab}
          ariaLabel="Mode de gestion du portefeuille"
          fullWidth
          className="shrink-0"
        />

        {tab === "new" ? (
          <form onSubmit={handleSubmit} className="flex flex-col gap-3.5 max-h-[68vh] overflow-y-auto no-scrollbar pr-0.5">
            <SegmentedControl
              options={[
                { key: "buy" as const, label: "Achat" },
                { key: "sell" as const, label: "Vente" },
                { key: "dividend" as const, label: "Dividende" },
              ]}
              value={orderType}
              onChange={(next) => setOrderType(next)}
              ariaLabel="Type d'opération"
            />

            {/* Asset picker */}
            <div className={SUBCARD_CLASS}>
              <div className="flex items-center gap-2 border-b border-white/[0.06] px-3 py-2">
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
                <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-[#1c1c1e]/70">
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
                    onClick={() => setSelectedAsset(null)}
                    className={`${MODAL_BUTTON_SECONDARY_CLASS} shrink-0 !px-2.5 !py-1 !text-[11.5px]`}
                  >
                    Changer
                  </button>
                </div>
              ) : (
                <div className="max-h-36 overflow-y-auto no-scrollbar divide-y divide-white/[0.05]">
                  {(searchQuery.trim() ? searchResults : quickPresets).map((item) => (
                    <button
                      key={item.symbol}
                      type="button"
                      onClick={() => handleSelectAsset(item)}
                      className="flex w-full items-center justify-between gap-2 px-3.5 py-2 text-left transition-colors hover:bg-[#1c1c1e] cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-[12.5px] font-medium text-[#f5f5f5]">
                          {item.name}
                        </p>
                        <p className="truncate text-[11px] text-[#8e8e92]">
                          {item.symbol} · {item.exchange}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-[5px] bg-[#1c1c1e] px-2 py-0.5 text-[11px] text-[#d4d4d8]">
                        {formatEnvelopeShort(item.defaultEnvelope)}
                      </span>
                    </button>
                  ))}
                  {isSearching && (
                    <p className="px-3.5 py-2 text-[12px] text-[#8e8e92]">
                      Recherche en cours…
                    </p>
                  )}
                  {!isSearching && searchQuery.trim() && searchResults.length === 0 && (
                    <p className="px-3.5 py-2 text-[12px] text-[#8e8e92]">
                      Aucun actif trouvé.
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Envelope + Asset class + Date */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <label className="space-y-1">
                <span className="block text-[11.5px] text-[#8e8e92]">Enveloppe</span>
                <select
                  value={envelope}
                  onChange={(e) => setEnvelope(e.target.value as InvestmentEnvelope)}
                  onKeyDown={stopInputKeyPropagation}
                  className={INPUT_CLASS}
                >
                  {ENVELOPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value} className="bg-[#121214]">
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="block text-[11.5px] text-[#8e8e92]">Classe</span>
                <select
                  value={assetClass}
                  onChange={(e) => setAssetClass(e.target.value as InvestmentAssetClass)}
                  onKeyDown={stopInputKeyPropagation}
                  className={INPUT_CLASS}
                >
                  {ASSET_CLASS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value} className="bg-[#121214]">
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="block text-[11.5px] text-[#8e8e92]">Date</span>
                <input
                  type="date"
                  value={orderDate}
                  onChange={(e) => setOrderDate(e.target.value)}
                  onKeyDown={stopInputKeyPropagation}
                  className={`${INPUT_CLASS} tabular-nums`}
                />
              </label>
            </div>

            {/* Amount / Quantity + Price + Fees */}
            {orderType !== "dividend" && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] text-[#8e8e92]">Saisie par</span>
                <SegmentedControl
                  options={[
                    { key: "amount" as const, label: "Montant €" },
                    { key: "quantity" as const, label: "Quantité" },
                  ]}
                  value={inputMode}
                  onChange={setInputMode}
                  ariaLabel="Mode de saisie de l'ordre"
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
                  <span className="block text-[11.5px] text-[#8e8e92]">Nombre de parts</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={quantityInput}
                    onChange={(e) => setQuantityInput(e.target.value)}
                    onKeyDown={stopInputKeyPropagation}
                    placeholder="1,5"
                    className={`${INPUT_CLASS} tabular-nums`}
                  />
                </label>
              )}

              {orderType !== "dividend" && (
                <>
                  <label className="space-y-1">
                    <span className="block text-[11.5px] text-[#8e8e92]">
                      Prix / part (€)
                    </span>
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
                    <span className="block text-[11.5px] text-[#8e8e92]">Frais (€)</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={feesInput}
                      onChange={(e) => setFeesInput(e.target.value)}
                      onKeyDown={stopInputKeyPropagation}
                      placeholder="0"
                      className={`${INPUT_CLASS} tabular-nums`}
                    />
                  </label>
                </>
              )}
            </div>

            {(priceHint || isFetchingDatePrice) && (
              <p className="text-[11.5px] text-[#8e8e92] tabular-nums">
                {isFetchingDatePrice ? "Récupération du cours historique en euros…" : priceHint}
              </p>
            )}

            {formError && (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-[8px] border border-[#ff6908]/30 bg-[#ff6908]/10 px-3 py-2 text-[12px] text-[#ffb085]"
              >
                <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[#ff6908]" />
                <span>{formError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className={MODAL_BUTTON_SECONDARY_CLASS}
              >
                Annuler
              </button>
              <button
                type="submit"
                className={`${MODAL_BUTTON_PRIMARY_CLASS} inline-flex items-center gap-1.5`}
              >
                <Plus className="h-3.5 w-3.5 stroke-[2]" />
                <span>Enregistrer</span>
              </button>
            </div>
          </form>
        ) : (
          <div className="flex flex-col gap-3">
            {orders.length === 0 ? (
              <div className="flex min-h-[160px] items-center justify-center rounded-[14px] border border-dashed border-[#2b2b2d] px-4 text-center text-[13px] text-[#8e8e92]">
                Aucun ordre enregistré pour le moment.
              </div>
            ) : (
              <div className={`${SUBCARD_CLASS} max-h-[55vh] overflow-y-auto no-scrollbar divide-y divide-white/[0.06]`}>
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
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-medium text-[#f5f5f5]">
                          {ord.name}
                        </p>
                        <p className="truncate text-[11.5px] text-[#8e8e92] tabular-nums">
                          {typeLabel} · {ord.symbol} · {formatEnvelopeShort(ord.envelope)} · {ord.date}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2.5 tabular-nums">
                        <span className="text-[13px] font-medium text-[#f5f5f5]">
                          {formatEuro(total, { decimals: 2 })}
                        </span>
                        <button
                          type="button"
                          onClick={() => onDeleteOrder(ord.id)}
                          aria-label={`Supprimer l'ordre ${ord.symbol}`}
                          className="flex h-7 w-7 items-center justify-center rounded-[7px] text-[#8e8e92] transition-colors hover:bg-[#242428] hover:text-rose-400 cursor-pointer"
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
