import { OWNER_RULE_PREFIX } from "./ownerNames";
import { sanitizeAllocationTargets, type AllocationTargets } from "./allocationTargets";
import { sanitizeManualSavings, type ManualSavingsAccount } from "./manualSavings";

export type SpendingCeilingMode = "percent" | "fixed";

export interface FixedChargeItem {
  id: string;
  label: string;
  amount: number;
}

export interface KronaSettings {
  spendingCeilingMode: SpendingCeilingMode;
  spendingCeilingPercent: number;
  spendingCeilingAmount: number;
  fixedCharges: FixedChargeItem[];
  monthlyDcaGoal: number;
  /** Allocation cible du portefeuille : part visée (en %) par position (`symbole::enveloppe`). */
  allocationTargets: AllocationTargets;
  exclusionRules: string[];
  /** « Mes noms » : prénom et nom du titulaire, pour reconnaître les virements entre ses comptes. */
  ownerNames: string[];
  /** Livrets saisis à la main : solde de départ, puis virements repérés sur le compte courant. */
  manualSavings: ManualSavingsAccount[];
  bankLastSyncTime: string;
  bankConnected: boolean;
  bankRefreshesRemaining: number;
  demoMode?: boolean;
}

export const SETTINGS_STORAGE_KEY = "krona:settings:v1";

export const DEFAULT_SETTINGS: KronaSettings = {
  spendingCeilingMode: "percent",
  spendingCeilingPercent: 70,
  spendingCeilingAmount: 4500,
  fixedCharges: [],
  monthlyDcaGoal: 0,
  allocationTargets: {},
  exclusionRules: ["Livret A", "PEA", "Trade Republic", "Virement interne"],
  ownerNames: [],
  manualSavings: [],
  bankLastSyncTime: "—",
  bankConnected: false,
  bankRefreshesRemaining: 4,
  demoMode: false,
};

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

export function sanitizeSettings(raw: unknown): KronaSettings {
  if (!raw || typeof raw !== "object") return DEFAULT_SETTINGS;
  const obj = raw as Record<string, unknown>;

  const spendingCeilingMode: SpendingCeilingMode =
    obj.spendingCeilingMode === "fixed" ? "fixed" : "percent";

  const fixedCharges: FixedChargeItem[] = Array.isArray(obj.fixedCharges)
    ? obj.fixedCharges
        .filter(
          (item): item is FixedChargeItem =>
            Boolean(item) &&
            typeof item === "object" &&
            typeof (item as FixedChargeItem).id === "string" &&
            typeof (item as FixedChargeItem).label === "string" &&
            typeof (item as FixedChargeItem).amount === "number" &&
            Number.isFinite((item as FixedChargeItem).amount) &&
            (item as FixedChargeItem).label.trim().length > 0 &&
            (item as FixedChargeItem).amount >= 0
        )
        .map((item) => ({
          id: item.id,
          label: item.label.trim(),
          amount: Math.round(item.amount * 100) / 100,
        }))
    : DEFAULT_SETTINGS.fixedCharges;

  const exclusionRules: string[] = Array.isArray(obj.exclusionRules)
    ? Array.from(
        new Set(
          obj.exclusionRules
            .filter((tag): tag is string => typeof tag === "string")
            .map((tag) => tag.trim())
            .filter((tag) => tag.length > 0)
        )
      )
    : DEFAULT_SETTINGS.exclusionRules;

  const ownerNames: string[] = Array.isArray(obj.ownerNames)
    ? Array.from(
        new Set(
          obj.ownerNames
            .filter((name): name is string => typeof name === "string")
            .map((name) => name.trim().replace(/\s+/g, " "))
            .filter((name) => name.length > 0)
        )
      )
    : DEFAULT_SETTINGS.ownerNames;

  const bankLastSyncTime =
    typeof obj.bankLastSyncTime === "string" && obj.bankLastSyncTime.trim().length > 0
      ? obj.bankLastSyncTime.trim()
      : DEFAULT_SETTINGS.bankLastSyncTime;

  return {
    spendingCeilingMode,
    spendingCeilingPercent: Math.round(
      clampNumber(obj.spendingCeilingPercent, 1, 100, DEFAULT_SETTINGS.spendingCeilingPercent)
    ),
    spendingCeilingAmount: Math.round(
      clampNumber(obj.spendingCeilingAmount, 0, 1000000, DEFAULT_SETTINGS.spendingCeilingAmount)
    ),
    fixedCharges,
    monthlyDcaGoal: Math.round(
      clampNumber(obj.monthlyDcaGoal, 0, 1000000, DEFAULT_SETTINGS.monthlyDcaGoal)
    ),
    allocationTargets: sanitizeAllocationTargets(obj.allocationTargets),
    exclusionRules,
    ownerNames,
    manualSavings: sanitizeManualSavings(obj.manualSavings),
    bankLastSyncTime,
    bankConnected:
      typeof obj.bankConnected === "boolean"
        ? obj.bankConnected
        : DEFAULT_SETTINGS.bankConnected,
    bankRefreshesRemaining: Math.round(
      clampNumber(
        obj.bankRefreshesRemaining,
        0,
        4,
        DEFAULT_SETTINGS.bankRefreshesRemaining
      )
    ),
    demoMode:
      typeof obj.demoMode === "boolean"
        ? obj.demoMode
        : Boolean(DEFAULT_SETTINGS.demoMode),
  };
}

export function formatSyncTime(date: Date = new Date()): string {
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${hours}h${minutes}`;
}

/**
 * Règles d'exclusion réellement appliquées par le moteur : celles de l'utilisateur, plus ses
 * propres noms (dans les deux ordres) pour neutraliser les virements entre ses comptes.
 */
export function getEffectiveExclusionRules(
  settings: Pick<KronaSettings, "exclusionRules" | "ownerNames">
): string[] {
  return [
    ...settings.exclusionRules,
    ...(settings.ownerNames || []).map((name) => `${OWNER_RULE_PREFIX}${name}`),
  ];
}
