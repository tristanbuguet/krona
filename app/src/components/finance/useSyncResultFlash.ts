"use client";

import { useEffect, useState } from "react";
import { SYNC_RESULT_FLASH_MS, type BankSyncResult } from "@/lib/bank/syncResult";

/**
 * Rend le dernier résultat de synchro pendant `ms`, puis `null`.
 * À appeler dans un composant toujours monté (barre du haut) : le délai part de l'arrivée du résultat.
 */
export function useSyncResultFlash(
  result: BankSyncResult | null,
  ms: number = SYNC_RESULT_FLASH_MS
): BankSyncResult | null {
  const [expiredAt, setExpiredAt] = useState<number | null>(null);

  useEffect(() => {
    if (!result) return;
    const timer = window.setTimeout(() => setExpiredAt(result.at), ms);
    return () => window.clearTimeout(timer);
  }, [result, ms]);

  return result && expiredAt !== result.at ? result : null;
}
