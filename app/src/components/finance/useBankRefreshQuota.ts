"use client";

import { useEffect, useState } from "react";
import { resolveBankRefreshQuota } from "@/lib/bank/refreshQuota";
import type { BankRefreshQuota, BankSessionInfo } from "@/lib/types";

/**
 * Quota d'actualisations recalculé à l'heure courante à partir des horodatages de la session,
 * et non la copie figée à la dernière synchro. Se met à jour tout seul quand un créneau se libère.
 */
export function useBankRefreshQuota(
  bankSession: BankSessionInfo | null,
  fallbackRemaining: number
): BankRefreshQuota {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const hasTimestamps = Boolean(
    bankSession?.refreshTimestamps?.length || bankSession?.refreshQuota?.timestamps?.length
  );
  // Une synchro plus récente que la dernière mise à jour de l'horloge fait foi.
  const latestTimestampMs = Math.max(
    0,
    ...[...(bankSession?.refreshTimestamps || []), ...(bankSession?.refreshQuota?.timestamps || [])]
      .map((ts) => Date.parse(ts))
      .filter((ms) => Number.isFinite(ms))
  );
  const effectiveNowMs = Math.max(nowMs, latestTimestampMs);
  const quota: BankRefreshQuota = hasTimestamps
    ? resolveBankRefreshQuota(bankSession, effectiveNowMs)
    : {
        limit: 4,
        used: Math.max(0, 4 - fallbackRemaining),
        remaining: fallbackRemaining,
        timestamps: [],
        resetAt: null,
      };

  const resetAt = quota.remaining < quota.limit ? quota.resetAt : null;
  useEffect(() => {
    if (!resetAt) return;
    const delay = Math.max(1000, Date.parse(resetAt) - Date.now() + 1000);
    // setTimeout est plafonné à ~24,8 jours ; le créneau se libère au plus tard en 24 h.
    const timer = window.setTimeout(() => setNowMs(Date.now()), Math.min(delay, 24 * 3600 * 1000));
    return () => window.clearTimeout(timer);
  }, [resetAt]);

  return quota;
}
