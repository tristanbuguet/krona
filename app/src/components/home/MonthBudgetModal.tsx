"use client";

import { useId } from "react";
import { Modal, MODAL_SECTION_CLASS } from "@/components/ui/Modal";
import { CloseButton } from "@/components/ui/CloseButton";
import { formatEuro } from "@/lib/format";
import type { HomeComputedData } from "@/lib/financeTypes";

interface MonthBudgetModalProps {
  open: boolean;
  onClose: () => void;
  finDeMois: HomeComputedData["finDeMois"];
  monthLabel: string;
  daysInMonth: number;
}

type Sign = "plus" | "minus" | "none";

function Line({ label, amount, sign = "none", hint }: {
  label: string;
  amount: number;
  sign?: Sign;
  hint?: string;
}) {
  const prefix = sign === "plus" ? "+ " : sign === "minus" ? "− " : "";
  return (
    <div className="flex items-baseline justify-between gap-3 px-3.5 py-2">
      <span className="min-w-0 truncate text-[14px] text-text-soft">
        {label}
        {hint && <span className="ml-1.5 text-[12px] text-subtle">{hint}</span>}
      </span>
      <span
        className={`shrink-0 text-[14px] tabular-nums ${
          sign === "plus" ? "text-positive" : sign === "minus" ? "text-text-soft" : "text-foreground"
        }`}
      >
        {prefix}
        {formatEuro(Math.abs(amount))}
      </span>
    </div>
  );
}

function Total({ label, amount, approx = false }: { label: string; amount: number; approx?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-t border-white/[0.06] px-3.5 py-3">
      <span className="text-[14px] font-medium text-foreground">{label}</span>
      <span
        className={`shrink-0 text-[15px] font-semibold tabular-nums ${
          amount < 0 ? "text-negative" : "text-foreground"
        }`}
      >
        {approx && <span className="font-normal text-muted-foreground">≈ </span>}
        {formatEuro(amount)}
      </span>
    </div>
  );
}

function SectionTitle({ children }: { children: string }) {
  return (
    <div className="border-b border-white/[0.06] px-3.5 py-3">
      <span className="text-[13px] font-medium text-foreground">{children}</span>
    </div>
  );
}

/**
 * Mon mois : avec quoi le mois commence (solde au 1er, revenus, charges fixes),
 * ce qui est déjà parti, et où il devrait finir.
 */
export function MonthBudgetModal({ open, onClose, finDeMois, monthLabel, daysInMonth }: MonthBudgetModalProps) {
  const titleId = useId();
  const monthName = monthLabel.split(" ")[0]?.toLowerCase() ?? "";
  const f = finDeMois;
  const variableSpent = Math.max(0, f.spentToDate - f.paidFixedCharges);
  const projectedIncome = f.incomeToDate + f.expectedIncome;

  return (
    <Modal open={open} onClose={onClose} ariaLabelledBy={titleId} maxWidthClassName="max-w-md">
      <div className="flex flex-col gap-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <h2 id={titleId} className="text-[17px] font-semibold tracking-tight text-foreground">
              Mon mois
            </h2>
            <p className="truncate text-[13px] text-muted-foreground">{monthLabel}</p>
          </div>
          <CloseButton onClick={onClose} />
        </div>

        {/* Budget du mois : ce avec quoi le mois commence vraiment */}
        <div className="space-y-1">
          <p className="text-[13px] text-muted-foreground">Budget du mois</p>
          <p
            className={`font-serif text-[36px] font-semibold leading-[1.1] tracking-tight tabular-nums ${
              f.monthBudget < 0 ? "text-negative" : "text-foreground"
            }`}
          >
            {formatEuro(f.monthBudget)}
          </p>
          <p className="text-[12px] text-subtle tabular-nums">
            {formatEuro(f.openingBalance)} au 1er + {formatEuro(projectedIncome)} de revenus −{" "}
            {formatEuro(f.totalFixedCharges)} de charges fixes
          </p>
        </div>

        <section aria-label="Depuis le début du mois" className={MODAL_SECTION_CLASS}>
          <SectionTitle>{f.isCurrentMonth ? "Depuis le 1er" : "Sur le mois"}</SectionTitle>
          <div className="py-1.5">
            <Line label={`Solde au 1er ${monthName}`} amount={f.openingBalance} />
            <Line label={f.isCurrentMonth ? "Revenus reçus" : "Revenus"} amount={f.incomeToDate} sign="plus" />
            {f.isCurrentMonth && f.paidFixedCharges > 0 && (
              <Line label="Charges fixes payées" amount={f.paidFixedCharges} sign="minus" />
            )}
            <Line
              label={f.isCurrentMonth && f.paidFixedCharges > 0 ? "Dépenses courantes" : "Dépenses"}
              amount={f.isCurrentMonth ? variableSpent : f.spentToDate}
              sign="minus"
            />
          </div>
          <Total
            label={f.isCurrentMonth ? "Solde aujourd'hui" : `Solde au ${daysInMonth} ${monthName}`}
            amount={f.balanceNow}
          />
        </section>

        {f.isCurrentMonth && (
          <section aria-label="D'ici la fin du mois" className={MODAL_SECTION_CLASS}>
            <SectionTitle>{`D'ici le ${daysInMonth} ${monthName}`}</SectionTitle>
            <div className="py-1.5">
              {f.expectedIncome > 0 && (
                <Line label="Revenus attendus" amount={f.expectedIncome} sign="plus" />
              )}
              <Line label="Charges fixes à venir" amount={f.remainingFixedCharges} sign="minus" />
              <Line
                label="Dépenses estimées"
                hint={`${f.remainingDays} ${f.remainingDays > 1 ? "jours" : "jour"} au rythme actuel`}
                amount={f.projectedVariable}
                sign="minus"
              />
            </div>
            <Total label="Fin de mois" amount={f.value} approx />
          </section>
        )}
      </div>
    </Modal>
  );
}
