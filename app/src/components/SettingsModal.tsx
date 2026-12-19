"use client";

import { FormEvent, KeyboardEvent, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Home,
  Landmark,
  Plus,
  RefreshCw,
  Repeat,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  Modal,
  MODAL_BUTTON_PRIMARY_CLASS,
  MODAL_BUTTON_SECONDARY_CLASS,
} from "@/components/ui/Modal";
import { CloseButton } from "@/components/ui/CloseButton";
import { DataRow } from "@/components/ui/DataRow";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { BoursoBankLogo } from "@/components/home/BrandAndCategoryIcons";
import { useSettings } from "@/components/SettingsProvider";
import { useBankSync, useFinance } from "@/components/FinanceProvider";
import { formatEuro } from "@/lib/format";
import { formatNextRefreshLabel, formatRemainingRefreshLabel } from "@/lib/bankDeduplication";
import { Slider } from "@/components/ui/Slider";
import { useBankRefreshQuota } from "@/components/finance/useBankRefreshQuota";

export type SettingsTabKey = "budget" | "bank";

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  initialTab?: SettingsTabKey;
}

const SETTINGS_TABS: { key: SettingsTabKey; label: string }[] = [
  { key: "budget", label: "Budget & DCA" },
  { key: "bank", label: "Banque" },
];

const SUBCARD_CLASS =
  "rounded-[14px] border border-line bg-[#17171a] overflow-hidden";

const INPUT_BASE_CLASS =
  "rounded-[8px] border border-line bg-surface px-3 py-1.5 text-[13px] text-foreground placeholder:text-faint focus:border-[#4b4b52] focus:outline-none";

function stopInputKeyPropagation(e: KeyboardEvent<HTMLInputElement>) {
  if (e.key !== "Escape") {
    e.stopPropagation();
  }
}

function getFixedChargeVisual(label: string) {
  const normalized = label.toLowerCase();
  if (normalized.includes("loyer") || normalized.includes("maison") || normalized.includes("appart")) {
    return { Icon: Home, color: "#ff6908" };
  }
  if (normalized.includes("assurance") || normalized.includes("mutuelle")) {
    return { Icon: ShieldCheck, color: "#4566ff" };
  }
  if (
    normalized.includes("emprunt") ||
    normalized.includes("crédit") ||
    normalized.includes("credit") ||
    normalized.includes("prêt") ||
    normalized.includes("pret")
  ) {
    return { Icon: Landmark, color: "#a163f0" };
  }
  return { Icon: Repeat, color: "#02d05c" };
}

export function SettingsModal({
  open,
  onClose,
  initialTab = "budget",
}: SettingsModalProps) {
  const { settings, updateSettings } = useSettings();
  const { homeData, bankSession, isLiveBankData, isDemoMode } = useFinance();
  const refreshQuota = useBankRefreshQuota(bankSession, settings.bankRefreshesRemaining);
  const {
    isSyncingBank,
    isRecategorizing,
    orphanBankCount,
    bankSyncError,
    bankSyncWarnings,
    refreshBank,
    connectBank,
    recategorizeBankOrphans,
  } = useBankSync();

  const [recatFeedback, setRecatFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const [activeTab, setActiveTab] = useState<SettingsTabKey>(initialTab);
  const wasOpenRef = useRef(false);

  // Local draft strings so users can freely clear/edit numeric fields
  const [ceilingPctDraft, setCeilingPctDraft] = useState(
    String(settings.spendingCeilingPercent)
  );
  const [ceilingAmountDraft, setCeilingAmountDraft] = useState(
    String(settings.spendingCeilingAmount)
  );
  const [alertThresholdDraft, setAlertThresholdDraft] = useState(
    String(settings.categoryAlertThreshold)
  );
  const [dcaGoalDraft, setDcaGoalDraft] = useState(
    String(settings.monthlyDcaGoal)
  );

  // Fixed charge creation state
  const [newChargeLabel, setNewChargeLabel] = useState("");
  const [newChargeAmount, setNewChargeAmount] = useState("");

  // Exclusion rule creation state
  const [newRuleTag, setNewRuleTag] = useState("");
  const [newOwnerName, setNewOwnerName] = useState("");

  // Only sync drafts when the modal transitions from closed to open
  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setActiveTab(initialTab);
      setCeilingPctDraft(String(settings.spendingCeilingPercent));
      setCeilingAmountDraft(String(settings.spendingCeilingAmount));
      setAlertThresholdDraft(String(settings.categoryAlertThreshold));
      setDcaGoalDraft(String(settings.monthlyDcaGoal));
      setRecatFeedback(null);
    }
    wasOpenRef.current = open;
  }, [
    open,
    initialTab,
    settings.spendingCeilingPercent,
    settings.spendingCeilingAmount,
    settings.categoryAlertThreshold,
    settings.monthlyDcaGoal,
  ]);

  const monthIncome = homeData.cashflowHeadline.revenus;

  const totalFixedCharges = settings.fixedCharges.reduce(
    (sum, item) => sum + item.amount,
    0
  );
  const fixedChargesHasDecimals = settings.fixedCharges.some(
    (item) => !Number.isInteger(item.amount)
  );

  function parsePositiveIntInput(raw: string): number | null {
    const cleaned = raw.replace(/\s+/g, "").trim();
    if (!/^\d+$/.test(cleaned)) return null;
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : null;
  }

  function handleCeilingPctChange(raw: string) {
    if (raw !== "" && !/^\d*$/.test(raw)) return;
    setCeilingPctDraft(raw);
    const parsed = parsePositiveIntInput(raw);
    if (parsed !== null && parsed >= 1) {
      updateSettings({
        spendingCeilingPercent: Math.min(100, Math.max(1, parsed)),
      });
    }
  }

  function commitCeilingPct() {
    const parsed = parsePositiveIntInput(ceilingPctDraft);
    const clamped =
      parsed !== null
        ? Math.min(100, Math.max(1, parsed))
        : settings.spendingCeilingPercent;
    updateSettings({ spendingCeilingPercent: clamped });
    setCeilingPctDraft(String(clamped));
  }

  function handleCeilingAmountChange(raw: string) {
    if (raw !== "" && !/^\d*$/.test(raw)) return;
    setCeilingAmountDraft(raw);
    const parsed = parsePositiveIntInput(raw);
    if (parsed !== null) {
      updateSettings({
        spendingCeilingAmount: Math.min(1000000, Math.max(0, parsed)),
      });
    }
  }

  function commitCeilingAmount() {
    const parsed = parsePositiveIntInput(ceilingAmountDraft);
    const clamped =
      parsed !== null
        ? Math.min(1000000, Math.max(0, parsed))
        : settings.spendingCeilingAmount;
    updateSettings({ spendingCeilingAmount: clamped });
    setCeilingAmountDraft(String(clamped));
  }

  function handleAlertThresholdChange(raw: string) {
    if (raw !== "" && !/^\d*$/.test(raw)) return;
    setAlertThresholdDraft(raw);
    const parsed = parsePositiveIntInput(raw);
    if (parsed !== null && parsed >= 5) {
      updateSettings({
        categoryAlertThreshold: Math.min(100, Math.max(5, parsed)),
      });
    }
  }

  function commitAlertThreshold() {
    const parsed = parsePositiveIntInput(alertThresholdDraft);
    const clamped =
      parsed !== null
        ? Math.min(100, Math.max(5, parsed))
        : settings.categoryAlertThreshold;
    updateSettings({ categoryAlertThreshold: clamped });
    setAlertThresholdDraft(String(clamped));
  }

  function handleDcaGoalChange(raw: string) {
    if (raw !== "" && !/^\d*$/.test(raw)) return;
    setDcaGoalDraft(raw);
    const parsed = parsePositiveIntInput(raw);
    if (parsed !== null) {
      updateSettings({
        monthlyDcaGoal: Math.min(1000000, Math.max(0, parsed)),
      });
    }
  }

  function commitDcaGoal() {
    const parsed = parsePositiveIntInput(dcaGoalDraft);
    const clamped =
      parsed !== null
        ? Math.min(1000000, Math.max(0, parsed))
        : settings.monthlyDcaGoal;
    updateSettings({ monthlyDcaGoal: clamped });
    setDcaGoalDraft(String(clamped));
  }

  function handleNumericInputKeyDown(
    e: KeyboardEvent<HTMLInputElement>,
    commitFn: () => void
  ) {
    stopInputKeyPropagation(e);
    if (e.key === "Enter") {
      e.preventDefault();
      commitFn();
      e.currentTarget.blur();
    }
  }

  function handleAddFixedCharge(e: FormEvent) {
    e.preventDefault();
    const label = newChargeLabel.trim();
    const amount = Number(newChargeAmount.replace(",", "."));
    if (!label || !Number.isFinite(amount) || amount <= 0) return;

    const newItem = {
      id: `fc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label,
      amount: Math.round(amount * 100) / 100,
    };

    updateSettings((prev) => ({
      ...prev,
      fixedCharges: [...prev.fixedCharges, newItem],
    }));
    setNewChargeLabel("");
    setNewChargeAmount("");
  }

  function handleRemoveFixedCharge(id: string) {
    updateSettings((prev) => ({
      ...prev,
      fixedCharges: prev.fixedCharges.filter((item) => item.id !== id),
    }));
  }

  function handleAddExclusionRule(e: FormEvent) {
    e.preventDefault();
    const trimmed = newRuleTag.trim();
    if (!trimmed) return;

    const exists = settings.exclusionRules.some(
      (tag) => tag.toLowerCase() === trimmed.toLowerCase()
    );
    if (exists) {
      setNewRuleTag("");
      return;
    }

    updateSettings((prev) => ({
      ...prev,
      exclusionRules: [...prev.exclusionRules, trimmed],
    }));
    setNewRuleTag("");
  }

  // Prénom et nom : un seul mot (prénom seul) exclurait aussi des virements de proches.
  const newOwnerNameValid = newOwnerName.trim().split(/\s+/).filter(Boolean).length >= 2;

  function handleAddOwnerName(e: FormEvent) {
    e.preventDefault();
    const trimmed = newOwnerName.trim().replace(/\s+/g, " ");
    if (!newOwnerNameValid) return;
    const exists = settings.ownerNames.some(
      (name) => name.toLowerCase() === trimmed.toLowerCase()
    );
    if (!exists) {
      updateSettings((prev) => ({ ...prev, ownerNames: [...prev.ownerNames, trimmed] }));
    }
    setNewOwnerName("");
  }

  function handleRemoveOwnerName(nameToRemove: string) {
    updateSettings((prev) => ({
      ...prev,
      ownerNames: prev.ownerNames.filter((name) => name !== nameToRemove),
    }));
  }

  function handleRemoveExclusionRule(tagToRemove: string) {
    updateSettings((prev) => ({
      ...prev,
      exclusionRules: prev.exclusionRules.filter((tag) => tag !== tagToRemove),
    }));
  }

  const ceilingEquivalentEuro = Math.round(
    (settings.spendingCeilingPercent / 100) * monthIncome
  );
  const ceilingEquivalentPercent =
    monthIncome > 0
      ? Math.round((settings.spendingCeilingAmount / monthIncome) * 100)
      : 0;

  return (
    <Modal
      open={open}
      onClose={onClose}
      ariaLabelledBy="krona-settings-title"
      maxWidthClassName="max-w-[480px]"
    >
      <div className="flex h-[640px] max-h-[calc(100dvh-4.5rem)] flex-col gap-3.5 max-sm:max-h-[calc(var(--app-height,100dvh)-env(safe-area-inset-top)-5.5rem)]">
        {/* Compact Header */}
        <div className="flex shrink-0 items-center justify-between gap-3">
          <h2
            id="krona-settings-title"
            className="text-[17px] font-semibold tracking-tight text-foreground"
          >
            Paramètres
          </h2>
          <CloseButton
            onClick={onClose}
            aria-label="Fermer les paramètres"
          />
        </div>

        {/* 2-Tab Segmented Toggle */}
        <SegmentedControl
          options={SETTINGS_TABS}
          value={activeTab}
          onChange={setActiveTab}
          ariaLabel="Catégories de paramètres"
          role="tablist"
          fullWidth
          className="shrink-0"
        />

        {/* Fixed-height Tab Content */}
        <div className="min-h-0 flex-1 overflow-y-auto no-scrollbar">
          {activeTab === "budget" && (
            <div role="tabpanel" className="flex h-full flex-col gap-3">
              {/* Seuils & objectifs regroupés */}
              <div
                className={`${SUBCARD_CLASS} shrink-0 divide-y divide-white/[0.06]`}
              >
                {/* Plafond de dépenses mensuel */}
                <div className="space-y-2.5 p-3.5">
                  <div className="flex items-center justify-between gap-3">
                    <label
                      htmlFor="settings-spending-ceiling"
                      className="text-[13px] font-medium text-foreground"
                    >
                      Plafond de dépenses mensuel
                    </label>
                    <SegmentedControl
                      options={[
                        { key: "percent", label: "% revenus" },
                        { key: "fixed", label: "€ fixe" },
                      ]}
                      value={settings.spendingCeilingMode}
                      onChange={(mode) =>
                        updateSettings({ spendingCeilingMode: mode })
                      }
                      ariaLabel="Mode du plafond mensuel"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <div className="relative w-32 shrink-0">
                      <input
                        id="settings-spending-ceiling"
                        type="text"
                        inputMode="numeric"
                        value={
                          settings.spendingCeilingMode === "percent"
                            ? ceilingPctDraft
                            : ceilingAmountDraft
                        }
                        onChange={(e) =>
                          settings.spendingCeilingMode === "percent"
                            ? handleCeilingPctChange(e.target.value)
                            : handleCeilingAmountChange(e.target.value)
                        }
                        onBlur={() =>
                          settings.spendingCeilingMode === "percent"
                            ? commitCeilingPct()
                            : commitCeilingAmount()
                        }
                        onKeyDown={(e) =>
                          handleNumericInputKeyDown(
                            e,
                            settings.spendingCeilingMode === "percent"
                              ? commitCeilingPct
                              : commitCeilingAmount
                          )
                        }
                        className={`${INPUT_BASE_CLASS} w-full pr-8 tabular-nums`}
                      />
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[12.5px] text-subtle">
                        {settings.spendingCeilingMode === "percent" ? "%" : "€"}
                      </span>
                    </div>

                    <span className="text-right text-[12px] text-subtle tabular-nums">
                      {settings.spendingCeilingMode === "percent"
                        ? `≈ ${formatEuro(ceilingEquivalentEuro)}`
                        : `≈ ${ceilingEquivalentPercent} % des revenus`}
                    </span>
                  </div>
                </div>

                {/* Seuil d'alerte catégories */}
                <div className="space-y-2 p-3.5">
                  <label
                    htmlFor="settings-alert-threshold"
                    className="block text-[13px] font-medium text-foreground"
                  >
                    Seuil d&apos;alerte catégories
                  </label>

                  <div className="flex items-center gap-3">
                    <Slider
                      min={5}
                      max={100}
                      value={settings.categoryAlertThreshold}
                      ariaLabel="Ajuster le seuil d'alerte catégories"
                      onChange={(val) => {
                        setAlertThresholdDraft(String(val));
                        updateSettings({ categoryAlertThreshold: val });
                      }}
                      onKeyDown={stopInputKeyPropagation}
                      className="flex-1"
                    />
                    <div className="relative w-20 shrink-0">
                      <input
                        id="settings-alert-threshold"
                        type="text"
                        inputMode="numeric"
                        value={alertThresholdDraft}
                        onChange={(e) =>
                          handleAlertThresholdChange(e.target.value)
                        }
                        onBlur={commitAlertThreshold}
                        onKeyDown={(e) =>
                          handleNumericInputKeyDown(e, commitAlertThreshold)
                        }
                        className={`${INPUT_BASE_CLASS} w-full pr-6 tabular-nums`}
                      />
                      <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[12.5px] text-subtle">
                        %
                      </span>
                    </div>
                  </div>
                </div>

                {/* Objectif DCA mensuel */}
                <div className="flex items-center justify-between gap-3 p-3.5">
                  <label
                    htmlFor="settings-dca-goal"
                    className="text-[13px] font-medium text-foreground"
                  >
                    Objectif DCA mensuel
                  </label>

                  <div className="relative w-36 shrink-0">
                    <input
                      id="settings-dca-goal"
                      type="text"
                      inputMode="numeric"
                      value={dcaGoalDraft}
                      onChange={(e) => handleDcaGoalChange(e.target.value)}
                      onBlur={commitDcaGoal}
                      onKeyDown={(e) =>
                        handleNumericInputKeyDown(e, commitDcaGoal)
                      }
                      className={`${INPUT_BASE_CLASS} w-full pr-16 tabular-nums`}
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[12px] text-subtle">
                      € / mois
                    </span>
                  </div>
                </div>
              </div>

              {/* Charges fixes mensuelles (DataRow list) */}
              <div
                className={`${SUBCARD_CLASS} flex min-h-[220px] flex-1 flex-col`}
              >
                <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/[0.06] px-3.5 py-3">
                  <span className="text-[13px] font-medium text-foreground">
                    Charges fixes mensuelles
                  </span>
                  <span className="text-[12px] text-subtle tabular-nums">
                    {formatEuro(totalFixedCharges, {
                      decimals: fixedChargesHasDecimals ? 2 : 0,
                    })}{" "}
                    / mois
                  </span>
                </div>

                {settings.fixedCharges.length > 0 ? (
                  <div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-3.5 py-2 no-scrollbar">
                    {settings.fixedCharges.map((charge) => {
                      const { Icon, color } = getFixedChargeVisual(charge.label);
                      return (
                        <DataRow
                          key={charge.id}
                          icon={
                            <Icon
                              className="h-4 w-4 stroke-[1.75]"
                              style={{ color }}
                            />
                          }
                          accentColor={color}
                          title={charge.label}
                          subtitle="Mensuel"
                          rightPrimary={formatEuro(charge.amount, {
                            decimals: Number.isInteger(charge.amount) ? 0 : 2,
                          })}
                          rightAction={
                            <button
                              type="button"
                              onClick={() => handleRemoveFixedCharge(charge.id)}
                              aria-label={`Supprimer ${charge.label}`}
                              className="relative flex h-6 w-6 items-center justify-center rounded-[6px] text-subtle opacity-100 transition-all duration-150 hover:bg-control hover:text-negative pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100 focus-visible:opacity-100 cursor-pointer after:absolute after:-inset-2 after:content-['']"
                            >
                              <Trash2 className="h-3.5 w-3.5 stroke-[1.75]" />
                            </button>
                          }
                          className="py-2"
                        />
                      );
                    })}
                  </div>
                ) : (
                  <p className="flex flex-1 items-center justify-center px-3.5 py-6 text-center text-[12px] text-[#858589]">
                    Aucune charge fixe
                  </p>
                )}

                <form
                  onSubmit={handleAddFixedCharge}
                  className="flex shrink-0 items-center gap-2 border-t border-white/[0.06] px-3.5 py-3"
                >
                  <input
                    type="text"
                    value={newChargeLabel}
                    onChange={(e) => setNewChargeLabel(e.target.value)}
                    onKeyDown={stopInputKeyPropagation}
                    placeholder="Nom (ex. Loyer)"
                    aria-label="Nom de la charge fixe"
                    className={`${INPUT_BASE_CLASS} min-w-0 flex-1`}
                  />
                  <div className="relative w-24 shrink-0">
                    <input
                      type="text"
                      inputMode="decimal"
                      value={newChargeAmount}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === "" || /^\d*([.,]\d{0,2})?$/.test(val)) {
                          setNewChargeAmount(val);
                        }
                      }}
                      onKeyDown={stopInputKeyPropagation}
                      placeholder="0"
                      aria-label="Montant mensuel en euros"
                      className={`${INPUT_BASE_CLASS} w-full pr-6 tabular-nums`}
                    />
                    <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[12px] text-subtle">
                      €
                    </span>
                  </div>
                  <button
                    type="submit"
                    disabled={
                      newChargeLabel.trim().length === 0 ||
                      !(Number(newChargeAmount.replace(",", ".")) > 0)
                    }
                    aria-label="Ajouter la charge fixe"
                    className={`${MODAL_BUTTON_SECONDARY_CLASS} flex h-[34px] items-center gap-1 px-2.5`}
                  >
                    <Plus className="h-3.5 w-3.5 stroke-[2]" />
                    <span className="hidden sm:inline">Ajouter</span>
                  </button>
                </form>
              </div>
            </div>
          )}

          {activeTab === "bank" && (
            <div role="tabpanel" className="flex flex-col gap-3">
              {/* Connexion BoursoBank (DataRow) */}
              <div className={`${SUBCARD_CLASS} p-3.5`}>
                <div className="px-2.5">
                  <DataRow
                    icon={<BoursoBankLogo className="h-4 w-4 text-foreground" />}
                    accentColor={
                      !settings.bankConnected
                        ? "#71717a"
                        : bankSyncError
                          ? "#ff6908"
                          : bankSyncWarnings.length > 0
                            ? "#f59e0b"
                            : "#02d05c"
                    }
                    title={bankSession?.aspspName || "BoursoBank"}
                    subtitle={
                      !settings.bankConnected
                        ? "Déconnecté"
                        : bankSyncError
                          ? `Erreur · synchro ${settings.bankLastSyncTime}`
                          : `Connecté · synchro ${settings.bankLastSyncTime}`
                    }
                    rightAction={
                      <button
                        type="button"
                        onClick={() =>
                          void (settings.bankConnected ? refreshBank() : connectBank())
                        }
                        disabled={
                          isSyncingBank ||
                          (settings.bankConnected &&
                            refreshQuota.remaining <= 0)
                        }
                        className={`${MODAL_BUTTON_PRIMARY_CLASS} flex shrink-0 items-center gap-1.5 !px-3 !py-1.5 !text-[12.5px]`}
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 stroke-[1.75] text-background ${
                            isSyncingBank ? "animate-spin" : ""
                          }`}
                        />
                        <span>
                          {isSyncingBank
                            ? "Synchro…"
                            : settings.bankConnected
                              ? "Synchroniser"
                              : "Connecter"}
                        </span>
                      </button>
                    }
                    className="py-1"
                  />
                </div>

                {settings.bankConnected && (
                  <div className="mt-2 flex items-center gap-1.5 px-2.5 text-[11.5px] text-subtle tabular-nums">
                    <Clock
                      className={`h-3 w-3 shrink-0 stroke-[2] ${
                        refreshQuota.remaining <= 0
                          ? "text-amber-400"
                          : "text-subtle"
                      }`}
                    />
                    <span>
                      {refreshQuota.remaining <= 0 && formatNextRefreshLabel(refreshQuota.resetAt)
                        ? formatNextRefreshLabel(refreshQuota.resetAt)
                        : formatRemainingRefreshLabel(refreshQuota.remaining)}
                    </span>
                  </div>
                )}

                {bankSyncError && (
                  <div
                    role="alert"
                    className="mt-2.5 flex items-start gap-2 rounded-[8px] border border-negative/30 bg-negative/10 px-2.5 py-2 text-[11.5px] leading-relaxed text-[#ffb085]"
                  >
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-negative" />
                    <span>{bankSyncError}</span>
                  </div>
                )}

                {bankSyncWarnings.length > 0 && (
                  <div
                    role="status"
                    className="mt-2.5 flex items-start gap-2 rounded-[8px] border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-[11.5px] leading-relaxed text-amber-200"
                  >
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                    <div className="space-y-0.5">
                      {bankSyncWarnings.map((warning) => (
                        <p key={warning}>{warning}</p>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Catégorisation IA (Gemini) */}
              <div className={`${SUBCARD_CLASS} p-3.5`}>
                <div className="flex items-center justify-between gap-3 px-2.5">
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium text-foreground">
                      Catégorisation IA (Gemini)
                    </p>
                    <p className="text-[12px] text-subtle tabular-nums">
                      {!isLiveBankData
                        ? "Connectez votre banque pour analyser vos opérations."
                        : orphanBankCount > 0
                          ? `${orphanBankCount} opération${orphanBankCount > 1 ? "s" : ""} classée${orphanBankCount > 1 ? "s" : ""} dans « Autre »`
                          : "Toutes vos opérations bancaires sont catégorisées."}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!isLiveBankData || isRecategorizing || isSyncingBank}
                    onClick={() => {
                      setRecatFeedback(null);
                      void recategorizeBankOrphans().then((res) => {
                        setRecatFeedback({
                          ok: res.ok,
                          message: res.message,
                        });
                      });
                    }}
                    className={`${MODAL_BUTTON_SECONDARY_CLASS} flex shrink-0 items-center gap-1.5 !px-3 !py-1.5 !text-[12.5px]`}
                  >
                    <Sparkles
                      className={`h-3.5 w-3.5 stroke-[1.75] text-muted-foreground ${
                        isRecategorizing ? "animate-pulse" : ""
                      }`}
                    />
                    <span>
                      {isRecategorizing ? "Analyse…" : "Relancer l'IA"}
                    </span>
                  </button>
                </div>

                {recatFeedback && (
                  <div
                    role={recatFeedback.ok ? "status" : "alert"}
                    className={`mt-2.5 flex items-start gap-2 rounded-[8px] border px-2.5 py-2 text-[11.5px] leading-relaxed ${
                      recatFeedback.ok
                        ? "border-positive/30 bg-positive/10 text-[#b7f5cf]"
                        : "border-negative/30 bg-negative/10 text-[#ffb085]"
                    }`}
                  >
                    {recatFeedback.ok ? (
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-positive" />
                    ) : (
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-negative" />
                    )}
                    <span>{recatFeedback.message}</span>
                  </div>
                )}
              </div>

              {/* Mode démonstration explicite (disponible hors connexion réelle) */}
              {!isLiveBankData && (
                <div className={`${SUBCARD_CLASS} p-3.5`}>
                  <div className="flex items-center justify-between gap-3 px-2.5">
                    <div className="min-w-0">
                      <p className="text-[13px] font-medium text-foreground">
                        Mode démonstration
                      </p>
                      <p className="text-[12px] text-subtle">
                        Afficher des comptes et opérations fictifs sans banque liée.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => updateSettings({ demoMode: !isDemoMode })}
                      className={`${MODAL_BUTTON_SECONDARY_CLASS} shrink-0 !px-3 !py-1.5 !text-[12.5px]`}
                    >
                      {isDemoMode ? "Désactiver" : "Activer"}
                    </button>
                  </div>
                </div>
              )}

              {/* Session */}
              <div className={SUBCARD_CLASS}>
                <div className="flex items-center justify-between gap-3 p-3.5">
                  <div className="space-y-0.5">
                    <p className="text-[13px] font-medium text-foreground">Session</p>
                    <p className="text-[12px] text-subtle">
                      Tu restes connecté un an sur cet appareil.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
                      // Rechargement complet volontaire : vide l'état financier en mémoire.
                      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
                      window.location.href = "/login";
                    }}
                    className={`${MODAL_BUTTON_SECONDARY_CLASS} shrink-0 !px-3 !py-1.5 !text-[12.5px]`}
                  >
                    Se déconnecter
                  </button>
                </div>
              </div>

              {/* Mes noms : virements entre ses propres comptes */}
              <div className={SUBCARD_CLASS}>
                <div className="space-y-3 p-3.5">
                  <div className="space-y-0.5">
                    <span className="block text-[13px] font-medium text-foreground">
                      Mes noms
                    </span>
                    <p className="text-[12px] text-subtle">
                      Un virement à ton nom est un virement entre tes comptes : il n&apos;est
                      compté ni en dépense ni en revenu.
                    </p>
                  </div>

                  {settings.ownerNames.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {settings.ownerNames.map((name) => (
                        <span
                          key={name}
                          className="inline-flex items-center gap-1.5 rounded-[6px] bg-control px-2.5 py-1 text-[12px] text-[#e4e4e7]"
                        >
                          <span>{name}</span>
                          <button
                            type="button"
                            onClick={() => handleRemoveOwnerName(name)}
                            aria-label={`Supprimer le nom ${name}`}
                            className="relative flex h-4 w-4 items-center justify-center rounded-[4px] text-subtle transition-colors hover:bg-[#2c2c30] hover:text-foreground cursor-pointer after:absolute after:-inset-2.5 after:content-['']"
                          >
                            <X className="h-3 w-3 stroke-[2]" />
                          </button>
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="py-2 text-center text-[12px] text-[#858589]">
                      Aucun nom renseigné
                    </p>
                  )}
                </div>

                <form
                  onSubmit={handleAddOwnerName}
                  className="flex items-center gap-2 border-t border-white/[0.06] px-3.5 py-3"
                >
                  <input
                    type="text"
                    value={newOwnerName}
                    onChange={(e) => setNewOwnerName(e.target.value)}
                    onKeyDown={stopInputKeyPropagation}
                    placeholder="Prénom Nom"
                    aria-label="Ajouter un nom du titulaire"
                    className={`${INPUT_BASE_CLASS} min-w-0 flex-1`}
                  />
                  <button
                    type="submit"
                    disabled={!newOwnerNameValid}
                    className={`${MODAL_BUTTON_SECONDARY_CLASS} flex h-[34px] items-center gap-1 px-2.5`}
                  >
                    <Plus className="h-3.5 w-3.5 stroke-[2]" />
                    <span>Ajouter</span>
                  </button>
                </form>
              </div>

              {/* Virements internes à ignorer */}
              <div className={SUBCARD_CLASS}>
                <div className="space-y-3 p-3.5">
                  <span className="block text-[13px] font-medium text-foreground">
                    Virements internes à ignorer
                  </span>

                  {settings.exclusionRules.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {settings.exclusionRules.map((tag) => (
                        <span
                          key={tag}
                          className="inline-flex items-center gap-1.5 rounded-[6px] bg-control px-2.5 py-1 text-[12px] text-[#e4e4e7]"
                        >
                          <span>{tag}</span>
                          <button
                            type="button"
                            onClick={() => handleRemoveExclusionRule(tag)}
                            aria-label={`Supprimer la règle ${tag}`}
                            className="relative flex h-4 w-4 items-center justify-center rounded-[4px] text-subtle transition-colors hover:bg-[#2c2c30] hover:text-foreground cursor-pointer after:absolute after:-inset-2.5 after:content-['']"
                          >
                            <X className="h-3 w-3 stroke-[2]" />
                          </button>
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="py-2 text-center text-[12px] text-[#858589]">
                      Aucune règle active
                    </p>
                  )}
                </div>

                <form
                  onSubmit={handleAddExclusionRule}
                  className="flex items-center gap-2 border-t border-white/[0.06] px-3.5 py-3"
                >
                  <input
                    type="text"
                    value={newRuleTag}
                    onChange={(e) => setNewRuleTag(e.target.value)}
                    onKeyDown={stopInputKeyPropagation}
                    placeholder="Ajouter un libellé (ex. Revolut)"
                    aria-label="Nouveau libellé à exclure"
                    className={`${INPUT_BASE_CLASS} min-w-0 flex-1`}
                  />
                  <button
                    type="submit"
                    disabled={newRuleTag.trim().length === 0}
                    className={`${MODAL_BUTTON_SECONDARY_CLASS} flex h-[34px] items-center gap-1 px-2.5`}
                  >
                    <Plus className="h-3.5 w-3.5 stroke-[2]" />
                    <span>Ajouter</span>
                  </button>
                </form>
              </div>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
