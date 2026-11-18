"use client";

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
} from "react";
import {
  UserProfile,
  SyncStatus,
  CloudSyncPayload,
  mergeCloudAndLocalData,
  normalizeUserFinancialPayload,
  readLocalFinancialData,
  writeLocalFinancialData,
} from "@/lib/cloudSync";

interface AuthContextValue {
  user: UserProfile;
  isAuthenticated: boolean;
  syncStatus: SyncStatus;
  lastSyncedAt: string | null;
  triggerCloudSync: (mode?: "merge" | "overwrite") => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const PERSONAL_USER_ID = "personal_tristan";
export const PERSONAL_USER_PROFILE: UserProfile = {
  id: PERSONAL_USER_ID,
  name: "Tristan",
  givenName: "Tristan",
  familyName: "",
  email: "Espace personnel",
};

const CLOUD_FALLBACK_PREFIX = "krona_cloud_backup_";

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("idle");
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const syncTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const userRef = useRef<UserProfile>(PERSONAL_USER_PROFILE);
  const isInternalWriteRef = useRef<boolean>(false);
  const isSyncingInProgressRef = useRef<boolean>(false);
  const pendingSyncAfterCurrentRef = useRef<"merge" | "overwrite" | null>(null);

  // Synchronisation effective avec le Cloud sans boucle infinie de localStorage
  const performSync = useCallback(
    async (
      activeUser: UserProfile,
      mode: "merge" | "overwrite" = "merge",
      notifyComponents = false
    ) => {
      if (isSyncingInProgressRef.current) {
        pendingSyncAfterCurrentRef.current = mode;
        return;
      }
      isSyncingInProgressRef.current = true;
      setSyncStatus((prev) => (prev === "syncing" ? prev : "syncing"));

      try {
        const localData = readLocalFinancialData();

        // Lecture du backup cloud local de secours au cas où le serveur est hors-ligne
        let localBackupCloud: Partial<CloudSyncPayload> | null = null;
        try {
          const rawBackup = localStorage.getItem(
            `${CLOUD_FALLBACK_PREFIX}${activeUser.id}`
          );
          if (rawBackup) {
            localBackupCloud = JSON.parse(rawBackup);
          }
        } catch {}

        // Appel à l'API de synchronisation Cloud Next.js
        let syncedPayload: CloudSyncPayload | null = null;
        try {
          if (mode === "merge") {
            let serverCloudPayload: Partial<CloudSyncPayload> | null = null;
            try {
              const getRes = await fetch(
                `/api/sync?userId=${encodeURIComponent(activeUser.id)}`,
                {
                  method: "GET",
                  headers: {
                    "x-krona-user-id": activeUser.id,
                    "x-user-email": activeUser.email,
                  },
                }
              );
              if (getRes.ok) {
                const getData = (await getRes.json()) as {
                  success?: boolean;
                  data?: Partial<CloudSyncPayload> | null;
                  payload?: Partial<CloudSyncPayload> | null;
                };
                serverCloudPayload = getData?.data ?? getData?.payload ?? null;
              }
            } catch {}

            const candidatePayload = mergeCloudAndLocalData(
              localData,
              serverCloudPayload || localBackupCloud
            );

            const res = await fetch("/api/sync", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "x-krona-user-id": activeUser.id,
                "x-user-email": activeUser.email,
              },
              body: JSON.stringify({
                userId: activeUser.id,
                email: activeUser.email,
                data: candidatePayload,
                payload: candidatePayload,
                mode: "merge",
              }),
            });

            if (res.ok) {
              const data = (await res.json()) as {
                success?: boolean;
                data?: CloudSyncPayload;
                payload?: CloudSyncPayload;
              };
              if (data?.data || data?.payload) {
                syncedPayload = (data.data || data.payload) as CloudSyncPayload;
              }
            }
          } else {
            const candidatePayload = normalizeUserFinancialPayload(localData);
            const res = await fetch("/api/sync", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "x-krona-user-id": activeUser.id,
                "x-user-email": activeUser.email,
              },
              body: JSON.stringify({
                userId: activeUser.id,
                email: activeUser.email,
                data: candidatePayload,
                payload: candidatePayload,
                mode: "overwrite",
              }),
            });

            if (res.ok) {
              const data = (await res.json()) as {
                success?: boolean;
                data?: CloudSyncPayload;
                payload?: CloudSyncPayload;
              };
              if (data?.data || data?.payload) {
                syncedPayload = (data.data || data.payload) as CloudSyncPayload;
              }
            }
          }
        } catch {
          // Repli silencieux en local-first si hors-ligne
        }

        if (!syncedPayload) {
          syncedPayload = mergeCloudAndLocalData(localData, localBackupCloud);
        }

        // Sauvegarde du miroir cloud et mise à jour du stockage local
        isInternalWriteRef.current = true;
        try {
          try {
            localStorage.setItem(
              `${CLOUD_FALLBACK_PREFIX}${activeUser.id}`,
              JSON.stringify(syncedPayload)
            );
          } catch {
            // Si le quota local est saturé, la sauvegarde serveur /api/sync prime
          }

          writeLocalFinancialData(syncedPayload);
        } catch {
        } finally {
          isInternalWriteRef.current = false;
        }

        if (notifyComponents && typeof window !== "undefined") {
          window.dispatchEvent(
            new CustomEvent("krona-cloud-data-restored", {
              detail: { payload: syncedPayload, data: syncedPayload },
            })
          );
        }

        const nowIso =
          syncedPayload.lastUpdated ||
          syncedPayload.updatedAt ||
          new Date().toISOString();
        setLastSyncedAt(nowIso);
        setSyncStatus((prev) => (prev === "synced" ? prev : "synced"));
      } catch (err) {
        console.warn("[Krona Auth] Erreur de synchronisation:", err);
        setSyncStatus((prev) => (prev === "error" ? prev : "error"));
      } finally {
        isSyncingInProgressRef.current = false;
        const queuedMode = pendingSyncAfterCurrentRef.current;
        pendingSyncAfterCurrentRef.current = null;
        if (queuedMode) {
          setTimeout(() => {
            performSync(userRef.current, queuedMode, false);
          }, 300);
        }
      }
    },
    []
  );

  // Initialisation directe du profil personnel et nettoyage discret de l'ancien cache OAuth
  useEffect(() => {
    try {
      localStorage.removeItem("krona_google_user_v1");
    } catch {}
    userRef.current = PERSONAL_USER_PROFILE;
    performSync(PERSONAL_USER_PROFILE, "merge", true);
  }, [performSync]);

  // Interception transparente des écritures localStorage (uniquement les mutations utilisateur réelles)
  useEffect(() => {
    if (typeof window === "undefined") return;

    const watchedKeys = new Set([
      "financeTransactions_v1",
      "categoryBudgets",
      "fixedIncomeSettings",
      "krona_ignored_subscriptions",
      "krona_merchant_knowledge",
      "krona_monthly_limit_config",
      "krona_monthly_spending_limit",
      "krona_accounts_v1",
      "krona_selected_bank",
      "krona_selected_month",
    ]);

    const scheduleBackgroundSync = (
      mode: "merge" | "overwrite" = "overwrite",
      delayMs = 800
    ) => {
      if (isInternalWriteRef.current) {
        return;
      }
      if (syncTimeoutRef.current) {
        clearTimeout(syncTimeoutRef.current);
        syncTimeoutRef.current = null;
      }
      if (isSyncingInProgressRef.current) {
        pendingSyncAfterCurrentRef.current = mode;
        return;
      }
      if (delayMs <= 0) {
        performSync(userRef.current, mode, false);
        return;
      }
      syncTimeoutRef.current = setTimeout(() => {
        if (!isInternalWriteRef.current) {
          performSync(userRef.current, mode, false);
        }
      }, delayMs);
    };

    const originalSetItem = Storage.prototype.setItem;
    const originalRemoveItem = Storage.prototype.removeItem;

    Storage.prototype.setItem = function (key: string, value: string) {
      const previousValue =
        this === window.localStorage
          ? (() => {
              try {
                return this.getItem(key);
              } catch {
                return null;
              }
            })()
          : null;

      try {
        originalSetItem.apply(this, [key, value]);
      } catch (err: unknown) {
        const isQuotaExceeded =
          Boolean(err && typeof err === "object" && (
            ("name" in err && (err as { name: unknown }).name === "QuotaExceededError") ||
            ("code" in err && (err as { code: unknown }).code === 22) ||
            ("number" in err && (err as { number: unknown }).number === -2147024882)
          ));

        if (isQuotaExceeded) {
          try {
            for (let i = 0; i < window.localStorage.length; i++) {
              const k = window.localStorage.key(i);
              if (k && k.startsWith("krona_cloud_backup_")) {
                window.localStorage.removeItem(k);
              }
            }
            originalSetItem.apply(this, [key, value]);
          } catch (retryErr) {
            console.warn(
              `[Krona Storage] Quota de stockage local dépassé pour '${key}':`,
              retryErr
            );
            return;
          }
        } else {
          console.warn(`[Krona Storage] Erreur setItem sur '${key}':`, err);
          return;
        }
      }

      if (
        this === window.localStorage &&
        !isInternalWriteRef.current &&
        watchedKeys.has(key) &&
        previousValue !== value
      ) {
        scheduleBackgroundSync("overwrite");
      }
    };

    Storage.prototype.removeItem = function (key: string) {
      try {
        originalRemoveItem.apply(this, [key]);
      } catch (err) {
        console.warn(`[Krona Storage] Erreur removeItem sur '${key}':`, err);
      }
      if (
        this === window.localStorage &&
        !isInternalWriteRef.current &&
        watchedKeys.has(key)
      ) {
        scheduleBackgroundSync("overwrite");
      }
    };

    const handleCustomSyncEvent = (e: Event) => {
      const customEv = e as CustomEvent<{ mode?: "merge" | "overwrite"; immediate?: boolean }>;
      const requestedMode = customEv?.detail?.mode === "merge" ? "merge" : "overwrite";
      const immediate = Boolean(customEv?.detail?.immediate);
      scheduleBackgroundSync(requestedMode, immediate ? 0 : 800);
    };

    const handleServerPayloadSynced = (e: Event) => {
      const customEv = e as CustomEvent<{ payload?: CloudSyncPayload; data?: CloudSyncPayload }>;
      const syncedPayload = customEv?.detail?.payload || customEv?.detail?.data;
      if (!syncedPayload) return;

      if (syncTimeoutRef.current) {
        clearTimeout(syncTimeoutRef.current);
        syncTimeoutRef.current = null;
      }

      isInternalWriteRef.current = true;
      try {
        try {
          localStorage.setItem(
            `${CLOUD_FALLBACK_PREFIX}${userRef.current.id}`,
            JSON.stringify(syncedPayload)
          );
        } catch {}
        writeLocalFinancialData(syncedPayload);
      } finally {
        isInternalWriteRef.current = false;
      }

      const syncedIso =
        syncedPayload.lastUpdated ||
        syncedPayload.updatedAt ||
        new Date().toISOString();
      setLastSyncedAt(syncedIso);
      setSyncStatus((prev) => (prev === "synced" ? prev : "synced"));
    };

    window.addEventListener("krona-local-data-mutated", handleCustomSyncEvent);
    window.addEventListener("krona-server-payload-synced", handleServerPayloadSynced);

    return () => {
      Storage.prototype.setItem = originalSetItem;
      Storage.prototype.removeItem = originalRemoveItem;
      window.removeEventListener("krona-local-data-mutated", handleCustomSyncEvent);
      window.removeEventListener("krona-server-payload-synced", handleServerPayloadSynced);
      if (syncTimeoutRef.current) {
        clearTimeout(syncTimeoutRef.current);
      }
    };
  }, [performSync]);

  const triggerCloudSync = useCallback(
    async (mode: "merge" | "overwrite" = "merge") => {
      await performSync(userRef.current, mode, false);
    },
    [performSync]
  );

  return (
    <AuthContext.Provider
      value={{
        user: PERSONAL_USER_PROFILE,
        isAuthenticated: true,
        syncStatus,
        lastSyncedAt,
        triggerCloudSync,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}
