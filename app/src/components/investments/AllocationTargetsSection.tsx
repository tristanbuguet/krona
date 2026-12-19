"use client";

import { useMemo, useState, type KeyboardEvent } from "react";
import {
  MODAL_BUTTON_PRIMARY_CLASS,
  MODAL_BUTTON_SECONDARY_CLASS,
  MODAL_INPUT_CLASS,
  MODAL_SECTION_CLASS,
} from "@/components/ui/Modal";
import { DataRow } from "@/components/ui/DataRow";
import { useFinance } from "@/components/FinanceProvider";
import { PositionBrandIcon } from "./PositionBrandIcon";
import { useSettings } from "@/components/SettingsProvider";
import { roundPercentagesTo100 } from "@/lib/format";
import { PALETTE } from "@/lib/palette";

function stopInputKeyPropagation(e: KeyboardEvent<HTMLInputElement>) {
  if (e.key !== "Escape") e.stopPropagation();
}

/**
 * Allocation cible, dans les paramètres : part visée de chaque position (total 100 %).
 * La carte Allocation cible du portefeuille lit ces valeurs.
 */
export function AllocationTargetsSection() {
  const { investmentsData } = useFinance();
  const { settings, updateSettings } = useSettings();

  const positions = useMemo(
    () => [...investmentsData.positions].sort((a, b) => b.value - a.value),
    [investmentsData.positions]
  );
  const realShares = useMemo(
    () => roundPercentagesTo100(positions.map((p) => p.value), 0),
    [positions]
  );
  const targets = settings.allocationTargets;
  const hasSavedTargets = positions.some((p) => (targets[p.id] ?? 0) > 0);

  // Brouillon : cibles enregistrées, ou la répartition réelle comme point de départ.
  // Initialisé à l'ouverture de l'onglet, pour ne pas écraser la saisie à chaque rendu.
  const [draft, setDraft] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      positions.map((p, idx) => [
        p.id,
        String(hasSavedTargets ? targets[p.id] ?? 0 : realShares[idx] ?? 0),
      ])
    )
  );
  const [savedAt, setSavedAt] = useState<"saved" | "cleared" | null>(null);

  const values = positions.map((p) => {
    const parsed = Number((draft[p.id] ?? "").replace(",", "."));
    return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
  });
  const total = Math.round(values.reduce((sum, v) => sum + v, 0) * 10) / 10;
  const isValid = Math.abs(total - 100) < 0.05;
  const isDirty = positions.some(
    (p, idx) => values[idx] !== (hasSavedTargets ? targets[p.id] ?? 0 : -1)
  );

  function handleSave() {
    if (!isValid) return;
    updateSettings({
      allocationTargets: Object.fromEntries(positions.map((p, idx) => [p.id, values[idx]])),
    });
    setSavedAt("saved");
  }

  function handleClear() {
    updateSettings({ allocationTargets: {} });
    setDraft(Object.fromEntries(positions.map((p, idx) => [p.id, String(realShares[idx] ?? 0)])));
    setSavedAt("cleared");
  }

  return (
    <div className={`${MODAL_SECTION_CLASS} flex shrink-0 flex-col`}>
      <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] px-3.5 py-3">
        <span className="text-[13px] font-medium text-foreground">Allocation cible</span>
        {positions.length > 0 && (
          <span
            className={`text-[12px] font-medium tabular-nums ${
              isValid ? "text-subtle" : "text-negative-soft"
            }`}
          >
            Total {total.toLocaleString("fr-FR")} %
          </span>
        )}
      </div>

      {positions.length === 0 ? (
        <p className="px-3.5 py-6 text-center text-[12px] text-subtle">
          Aucune position à répartir.
        </p>
      ) : (
        <>
          {/* Mêmes lignes que les charges fixes et les abonnements : logo, nom, puis le champ. */}
          <div className="flex flex-col gap-0.5 px-3.5 py-2">
            {positions.map((pos, idx) => (
              <DataRow
                key={pos.id}
                iconVariant="raw"
                icon={
                  <PositionBrandIcon
                    brandKey={pos.brandKey}
                    ticker={pos.ticker}
                    symbol={pos.symbol}
                    name={pos.name}
                    accentColor={pos.accentColor || PALETTE.brandBlue}
                  />
                }
                title={pos.name}
                subtitle={`${pos.ticker} · actuel ${realShares[idx] ?? 0} %`}
                rightAction={
                  <span className="relative w-20 shrink-0">
                    <input
                      type="text"
                      inputMode="decimal"
                      value={draft[pos.id] ?? ""}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === "" || /^\d{0,3}([.,]\d?)?$/.test(val)) {
                          setDraft((prev) => ({ ...prev, [pos.id]: val }));
                          setSavedAt(null);
                        }
                      }}
                      onKeyDown={stopInputKeyPropagation}
                      aria-label={`Cible pour ${pos.ticker}`}
                      className={`${MODAL_INPUT_CLASS} w-full pr-7 text-right tabular-nums`}
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[12px] text-subtle">
                      %
                    </span>
                  </span>
                }
                className="py-2"
              />
            ))}
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-white/[0.06] px-3.5 py-3">
            <span className="min-w-0 truncate text-[12px] text-subtle">
              {savedAt === "saved"
                ? "Cible enregistrée"
                : savedAt === "cleared"
                  ? "Cible effacée"
                  : !isValid
                    ? "Le total doit faire 100 %"
                    : "Part visée de chaque position"}
            </span>
            <div className="flex shrink-0 gap-2">
              {hasSavedTargets && (
                <button type="button" onClick={handleClear} className={MODAL_BUTTON_SECONDARY_CLASS}>
                  Effacer
                </button>
              )}
              <button
                type="button"
                disabled={!isValid || !isDirty}
                onClick={handleSave}
                className={MODAL_BUTTON_PRIMARY_CLASS}
              >
                Enregistrer
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
