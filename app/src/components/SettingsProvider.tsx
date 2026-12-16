"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  ReactNode,
} from "react";
import {
  DEFAULT_SETTINGS,
  KronaSettings,
  SETTINGS_STORAGE_KEY,
  sanitizeSettings,
} from "@/lib/settings";

const SETTINGS_UPDATED_AT_KEY = "krona:settings:updatedAt:v1";
const DEFAULT_USER_ID = "personal_tristan";

interface SettingsContextValue {
  settings: KronaSettings;
  isHydrated: boolean;
  updateSettings: (
    updater:
      | Partial<KronaSettings>
      | ((prev: KronaSettings) => KronaSettings)
  ) => void;
  reconcileSettings: (patch: Partial<KronaSettings>) => void;
  resetSettings: () => void;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<KronaSettings>(DEFAULT_SETTINGS);
  const [isHydrated, setIsHydrated] = useState(false);
  const syncTimerRef = useRef<number | null>(null);
  const pendingSyncRef = useRef<{ settings: KronaSettings; updatedAt: string } | null>(null);
  const hasUserModifiedRef = useRef(false);

  useEffect(() => {
    let localUpdatedAt = 0;
    try {
      const stored = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        setSettings(sanitizeSettings(parsed));
      }
      const ts = window.localStorage.getItem(SETTINGS_UPDATED_AT_KEY);
      if (ts) {
        const parsedTs = Date.parse(ts);
        if (!Number.isNaN(parsedTs)) localUpdatedAt = parsedTs;
      }
    } catch {
      // Ignore malformed localStorage data and keep defaults
    } finally {
      setIsHydrated(true);
    }

    let cancelled = false;
    fetch(`/api/sync?userId=${encodeURIComponent(DEFAULT_USER_ID)}`, {
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (cancelled || !json || hasUserModifiedRef.current) return;
        const serverSettings =
          json.kronaSettings || json.data?.kronaSettings || json.data?.settings?.kronaSettings;
        const activeSession =
          json.data?.bankSession || json.data?.settings?.bankSession || null;
        const hasActiveBankSession = Boolean(activeSession?.sessionId);

        if (!serverSettings) {
          if (!hasActiveBankSession) {
            setSettings((prev) =>
              prev.bankConnected ? { ...prev, bankConnected: false } : prev
            );
          }
          return;
        }

        const serverTsRaw =
          json.data?.kronaSettingsUpdatedAt ||
          json.data?.settings?.kronaSettingsUpdatedAt ||
          json.updatedAt ||
          "";
        const serverTs = Date.parse(serverTsRaw) || 0;

        if (localUpdatedAt === 0 || serverTs > localUpdatedAt) {
          const sanitized = sanitizeSettings({
            ...serverSettings,
            bankConnected: hasActiveBankSession,
          });
          setSettings(sanitized);
          try {
            window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(sanitized));
            if (serverTs > 0) {
              window.localStorage.setItem(
                SETTINGS_UPDATED_AT_KEY,
                new Date(serverTs).toISOString()
              );
            }
          } catch {
            // Ignore storage errors
          }
        }
      })
      .catch(() => {
        // Offline / local fallback silently ignored
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!isHydrated) return;
    try {
      window.localStorage.setItem(
        SETTINGS_STORAGE_KEY,
        JSON.stringify(settings)
      );
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }, [settings, isHydrated]);

  useEffect(() => {
    function handleStorage(e: StorageEvent) {
      if (e.key !== SETTINGS_STORAGE_KEY || !e.newValue) return;
      try {
        setSettings(sanitizeSettings(JSON.parse(e.newValue)));
      } catch {
        // Ignore invalid cross-tab payload
      }
    }
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  const flushPendingSettingsSync = useCallback(() => {
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    const pending = pendingSyncRef.current;
    if (!pending) return;
    pendingSyncRef.current = null;

    fetch("/api/sync", {
      method: "POST",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userId: DEFAULT_USER_ID,
        kronaSettings: pending.settings,
        kronaSettingsUpdatedAt: pending.updatedAt,
        updatedAt: pending.updatedAt,
      }),
    }).catch(() => {
      // Ignore transient network errors
    });
  }, []);

  const persistSettingsToServer = useCallback(
    (nextSettings: KronaSettings) => {
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
      }
      const nowIso = new Date().toISOString();
      try {
        window.localStorage.setItem(SETTINGS_UPDATED_AT_KEY, nowIso);
      } catch {
        // Ignore storage errors
      }

      pendingSyncRef.current = { settings: nextSettings, updatedAt: nowIso };
      syncTimerRef.current = window.setTimeout(() => {
        flushPendingSettingsSync();
      }, 150);
    },
    [flushPendingSettingsSync]
  );

  useEffect(() => {
    const handlePageHide = () => {
      flushPendingSettingsSync();
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        flushPendingSettingsSync();
      }
    };
    window.addEventListener("pagehide", handlePageHide);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      window.removeEventListener("pagehide", handlePageHide);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      flushPendingSettingsSync();
    };
  }, [flushPendingSettingsSync]);

  const updateSettings = useCallback(
    (
      updater:
        | Partial<KronaSettings>
        | ((prev: KronaSettings) => KronaSettings)
    ) => {
      hasUserModifiedRef.current = true;
      setSettings((prev) => {
        const rawNext =
          typeof updater === "function" ? updater(prev) : { ...prev, ...updater };
        const next = sanitizeSettings(rawNext);
        persistSettingsToServer(next);
        return next;
      });
    },
    [persistSettingsToServer]
  );

  const reconcileSettings = useCallback((patch: Partial<KronaSettings>) => {
    setSettings((prev) => {
      const hasChange = Object.entries(patch).some(
        ([key, val]) => prev[key as keyof KronaSettings] !== val
      );
      if (!hasChange) return prev;
      return sanitizeSettings({ ...prev, ...patch });
    });
  }, []);

  const resetSettings = useCallback(() => {
    hasUserModifiedRef.current = true;
    setSettings(DEFAULT_SETTINGS);
    persistSettingsToServer(DEFAULT_SETTINGS);
  }, [persistSettingsToServer]);

  return (
    <SettingsContext.Provider
      value={{ settings, isHydrated, updateSettings, reconcileSettings, resetSettings }}
    >
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings(): SettingsContextValue {
  const ctx = useContext(SettingsContext);
  if (!ctx) {
    throw new Error("useSettings must be used within a SettingsProvider");
  }
  return ctx;
}
