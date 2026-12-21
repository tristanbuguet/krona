"use client";

import { HoldToConfirmButton } from "@/components/ui/HoldToConfirmButton";
import { type FormEvent, type KeyboardEvent, useMemo, useState } from "react";
import { PiggyBank, Pencil, Plus, Trash2 } from "lucide-react";
import { DataRow } from "@/components/ui/DataRow";
import {
  MODAL_BUTTON_PRIMARY_CLASS,
  MODAL_BUTTON_SECONDARY_CLASS,
  MODAL_INPUT_CLASS,
  MODAL_SECTION_CLASS,
} from "@/components/ui/Modal";
import { useSettings } from "@/components/SettingsProvider";
import { useFinance } from "@/components/FinanceProvider";
import { formatDayShort, formatEuro } from "@/lib/format";
import { PALETTE } from "@/lib/palette";
import {
  computeManualSavings,
  defaultSavingsKeywords,
  type ManualSavingsAccount,
} from "@/lib/manualSavings";

function stopInputKeyPropagation(e: KeyboardEvent<HTMLInputElement>) {
  if (e.key !== "Escape") e.stopPropagation();
}

/** « 1 234,56 », « 1234.5 », « 1 234 » → nombre, ou null. */
function parseAmount(raw: string): number | null {
  const cleaned = raw.replace(/[\s\u00a0\u202f€]/g, "").replace(",", ".");
  if (!/^-?\d+(\.\d{0,2})?$/.test(cleaned)) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

function parseKeywords(raw: string): string[] {
  return Array.from(new Set(raw.split(",").map((k) => k.trim()).filter((k) => k.length > 0)));
}

function formatMovementCount(count: number, sinceIso: string): string {
  const since = formatDayShort(sinceIso);
  if (count === 0) return `Solde saisi le ${since}`;
  return `Saisi le ${since} · ${count} virement${count > 1 ? "s" : ""} depuis`;
}

/**
 * Livrets saisis à la main (onglet Banque des paramètres) : solde de départ, puis le solde suit
 * les virements entre le livret et le compte courant.
 */
export function ManualSavingsSection() {
  const { settings, updateSettings } = useSettings();
  const { transactions, accounts, referenceDateIso } = useFinance();
  const today = referenceDateIso.slice(0, 10);

  const [newName, setNewName] = useState("Livret Bourso+");
  const [newBalance, setNewBalance] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editBalance, setEditBalance] = useState("");
  const [editKeywords, setEditKeywords] = useState("");

  const savingsAccountIds = useMemo(
    () =>
      new Set(
        accounts
          .filter((acc) => acc.type === "Livret d'épargne")
          .flatMap((acc) => [acc.id, acc.bankAccountHash, acc.bankAccountUid])
          .filter((id): id is string => Boolean(id))
      ),
    [accounts]
  );
  const snapshots = useMemo(
    () => computeManualSavings(settings.manualSavings, transactions, today, savingsAccountIds),
    [settings.manualSavings, transactions, today, savingsAccountIds]
  );

  const newBalanceValue = parseAmount(newBalance);
  const canAdd = newName.trim().length > 0 && newBalanceValue !== null;

  function saveAccounts(next: ManualSavingsAccount[]) {
    updateSettings({ manualSavings: next });
  }

  function handleAdd(e: FormEvent) {
    e.preventDefault();
    if (!canAdd || newBalanceValue === null) return;
    const name = newName.trim();
    saveAccounts([
      ...settings.manualSavings,
      {
        id: `ms-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name,
        balance: newBalanceValue,
        balanceDate: today,
        keywords: defaultSavingsKeywords(name),
      },
    ]);
    setNewName("");
    setNewBalance("");
  }

  function startEdit(account: ManualSavingsAccount, currentBalance: number) {
    setEditingId(account.id);
    setEditBalance(String(currentBalance).replace(".", ","));
    setEditKeywords(account.keywords.join(", "));
  }

  function handleSaveEdit(e: FormEvent, account: ManualSavingsAccount, currentBalance: number) {
    e.preventDefault();
    const balance = parseAmount(editBalance);
    if (balance === null) return;
    const keywords = parseKeywords(editKeywords);
    // Un nouveau solde devient le point de départ du jour ; sinon on garde l'ancien point de départ.
    const recalibrated = Math.abs(balance - currentBalance) >= 0.005;
    saveAccounts(
      settings.manualSavings.map((acc) =>
        acc.id === account.id
          ? {
              ...acc,
              balance: recalibrated ? balance : acc.balance,
              balanceDate: recalibrated ? today : acc.balanceDate,
              keywords,
            }
          : acc
      )
    );
    setEditingId(null);
  }

  function handleRemove(id: string) {
    saveAccounts(settings.manualSavings.filter((acc) => acc.id !== id));
    if (editingId === id) setEditingId(null);
  }

  return (
    <div className={MODAL_SECTION_CLASS}>
      <div className="space-y-0.5 p-3.5">
        <span className="block text-[13px] font-medium text-foreground">Livrets</span>
        <p className="text-[12px] text-subtle">
          Saisis le solde une fois : chaque virement entre le livret et ton compte courant le met à
          jour. Les intérêts arrivent sur le livret, recale le solde une fois par an.
        </p>
      </div>

      {settings.manualSavings.length > 0 && (
        <div className="flex flex-col gap-0.5 border-t border-white/[0.06] px-3.5 py-2">
          {settings.manualSavings.map((account) => {
            const snap = snapshots.find((s) => s.id === account.id);
            const balance = snap?.balance ?? account.balance;
            const count = snap?.movementsSinceAnchor.length ?? 0;
            const isEditing = editingId === account.id;
            return (
              <div key={account.id} className="flex flex-col">
                <DataRow
                  icon={<PiggyBank className="h-4 w-4 stroke-[1.75]" style={{ color: PALETTE.positive }} />}
                  title={account.name}
                  subtitle={formatMovementCount(count, account.balanceDate)}
                  rightPrimary={formatEuro(balance, { decimals: Number.isInteger(balance) ? 0 : 2 })}
                  rightAction={
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => (isEditing ? setEditingId(null) : startEdit(account, balance))}
                        aria-label={`Modifier ${account.name}`}
                        aria-expanded={isEditing}
                        className="relative flex h-6 w-6 items-center justify-center rounded-[5px] text-subtle transition-colors duration-150 hover:bg-control hover:text-foreground cursor-pointer after:absolute after:-inset-1 after:content-['']"
                      >
                        <Pencil className="h-3.5 w-3.5 stroke-[1.75]" />
                      </button>
                      <HoldToConfirmButton
                        onConfirm={() => handleRemove(account.id)}
                        ariaLabel={`Supprimer ${account.name}`}
                        hint={null}
                        className="flex h-6 w-6 items-center justify-center rounded-[5px] text-subtle transition-colors duration-150 hover:bg-control hover:text-negative cursor-pointer after:absolute after:-inset-1 after:content-['']"
                      >
                        <Trash2 className="h-3.5 w-3.5 stroke-[1.75]" />
                      </HoldToConfirmButton>
                    </div>
                  }
                  className="py-2"
                />

                {isEditing && (
                  <form
                    onSubmit={(e) => handleSaveEdit(e, account, balance)}
                    className="mb-2 flex flex-col gap-2 rounded-[8px] bg-control/60 p-2.5"
                  >
                    <label className="flex items-center justify-between gap-3 text-[12px] text-subtle">
                      <span>Solde aujourd&apos;hui</span>
                      <span className="relative w-32 shrink-0">
                        <input
                          type="text"
                          inputMode="decimal"
                          value={editBalance}
                          onChange={(e) => setEditBalance(e.target.value)}
                          onKeyDown={stopInputKeyPropagation}
                          className={`${MODAL_INPUT_CLASS} w-full pr-6 text-right tabular-nums`}
                        />
                        <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[12px] text-subtle">
                          €
                        </span>
                      </span>
                    </label>
                    <label className="flex flex-col gap-1 text-[12px] text-subtle">
                      <span>Libellés reconnus, séparés par une virgule</span>
                      <input
                        type="text"
                        value={editKeywords}
                        onChange={(e) => setEditKeywords(e.target.value)}
                        onKeyDown={stopInputKeyPropagation}
                        placeholder="Livret Bourso+, Virement depuis BoursoBank"
                        className={`${MODAL_INPUT_CLASS} w-full`}
                      />
                    </label>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className={`${MODAL_BUTTON_SECONDARY_CLASS} !px-3 !py-1.5 !text-[12px]`}
                      >
                        Annuler
                      </button>
                      <button
                        type="submit"
                        disabled={parseAmount(editBalance) === null}
                        className={`${MODAL_BUTTON_PRIMARY_CLASS} !px-3 !py-1.5 !text-[12px]`}
                      >
                        Enregistrer
                      </button>
                    </div>
                  </form>
                )}
              </div>
            );
          })}
        </div>
      )}

      <form onSubmit={handleAdd} className="flex items-center gap-2 border-t border-white/[0.06] px-3.5 py-3">
        <input
          type="text"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={stopInputKeyPropagation}
          placeholder="Livret Bourso+"
          aria-label="Nom du livret"
          className={`${MODAL_INPUT_CLASS} min-w-0 flex-1`}
        />
        <div className="relative w-28 shrink-0">
          <input
            type="text"
            inputMode="decimal"
            value={newBalance}
            onChange={(e) => setNewBalance(e.target.value)}
            onKeyDown={stopInputKeyPropagation}
            placeholder="Solde"
            aria-label="Solde actuel du livret"
            className={`${MODAL_INPUT_CLASS} w-full pr-6 tabular-nums`}
          />
          <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[12px] text-subtle">
            €
          </span>
        </div>
        <button
          type="submit"
          disabled={!canAdd}
          className={`${MODAL_BUTTON_SECONDARY_CLASS} flex h-[34px] shrink-0 items-center gap-1 px-2.5`}
        >
          <Plus className="h-3.5 w-3.5 stroke-[2]" />
          <span className="hidden sm:inline">Ajouter</span>
        </button>
      </form>
    </div>
  );
}
