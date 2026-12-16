/** Quota de synchronisations Enable Banking (4 par 24 h). */
import { BankRefreshQuota, BankSessionInfo } from "../types";

export const ENABLE_BANKING_MAX_DAILY_REFRESHES = 4;
export const ENABLE_BANKING_QUOTA_WINDOW_MS = 24 * 60 * 60 * 1000;
export const ENABLE_BANKING_HISTORY_DAYS = 89;

/**
 * Calcule le quota d'actualisations DSP2 restantes sur les dernières 24 heures (max 4 consultations).
 */
export function computeBankRefreshQuota(
  timestamps?: string[] | null,
  nowMs: number = Date.now(),
  limit: number = ENABLE_BANKING_MAX_DAILY_REFRESHES
): BankRefreshQuota {
  const rawList = Array.isArray(timestamps) ? timestamps : [];
  const validRecent = rawList
    .map((ts) => {
      const parsed = Date.parse(ts);
      return isNaN(parsed) ? null : { iso: new Date(parsed).toISOString(), ms: parsed };
    })
    .filter((item): item is { iso: string; ms: number } => {
      if (!item) return false;
      const age = nowMs - item.ms;
      return age >= -60_000 && age < ENABLE_BANKING_QUOTA_WINDOW_MS;
    })
    .sort((a, b) => a.ms - b.ms);

  const used = Math.min(limit, validRecent.length);
  const remaining = Math.max(0, limit - used);
  const resetAt =
    validRecent.length >= limit
      ? new Date(validRecent[validRecent.length - limit].ms + ENABLE_BANKING_QUOTA_WINDOW_MS).toISOString()
      : validRecent.length > 0
        ? new Date(validRecent[0].ms + ENABLE_BANKING_QUOTA_WINDOW_MS).toISOString()
        : null;

  return {
    limit,
    used,
    remaining,
    timestamps: validRecent.map((v) => v.iso),
    resetAt,
  };
}

export function resolveBankRefreshQuota(
  session?: Partial<BankSessionInfo> | null,
  nowMs: number = Date.now(),
  limit: number = ENABLE_BANKING_MAX_DAILY_REFRESHES
): BankRefreshQuota {
  const timestamps = session?.refreshTimestamps || session?.refreshQuota?.timestamps || [];
  return computeBankRefreshQuota(timestamps, nowMs, limit);
}

export function formatRemainingRefreshLabel(remaining: number): string {
  if (remaining <= 0) {
    return "0 actualisation restante sur 24 h";
  }
  if (remaining === 1) {
    return "1 actualisation restante sur 24 h";
  }
  return `${remaining} actualisations restantes sur 24 h`;
}

/**
 * Enregistre une nouvelle actualisation bancaire dans le quota 24h si la limite DSP2 (4/jour) n'est pas atteinte.
 */
export function consumeBankRefreshQuota(
  session?: Pick<BankSessionInfo, "refreshTimestamps" | "refreshQuota"> | null,
  nowMs: number = Date.now(),
  limit: number = ENABLE_BANKING_MAX_DAILY_REFRESHES
): { allowed: boolean; quota: BankRefreshQuota } {
  const existingTimestamps =
    session?.refreshTimestamps || session?.refreshQuota?.timestamps || [];
  const currentQuota = computeBankRefreshQuota(existingTimestamps, nowMs, limit);

  if (currentQuota.remaining <= 0) {
    return {
      allowed: false,
      quota: currentQuota,
    };
  }

  const nowIso = new Date(nowMs).toISOString();
  const nextTimestamps = [...currentQuota.timestamps, nowIso];
  const updatedQuota = computeBankRefreshQuota(nextTimestamps, nowMs, limit);

  return {
    allowed: true,
    quota: updatedQuota,
  };
}

/**
 * Heure à laquelle la prochaine actualisation se libère (fenêtre glissante de 24 h).
 * « 00h47 » le jour même, « demain à 00h47 » sinon.
 */
export function formatNextRefreshLabel(resetAtIso: string | null | undefined, nowMs: number = Date.now()): string | null {
  if (!resetAtIso) return null;
  const reset = new Date(resetAtIso);
  if (isNaN(reset.getTime())) return null;
  const time = `${String(reset.getHours()).padStart(2, "0")}h${String(reset.getMinutes()).padStart(2, "0")}`;
  const now = new Date(nowMs);
  const sameDay =
    reset.getFullYear() === now.getFullYear() &&
    reset.getMonth() === now.getMonth() &&
    reset.getDate() === now.getDate();
  return sameDay ? `Prochaine actualisation à ${time}` : `Prochaine actualisation demain à ${time}`;
}
