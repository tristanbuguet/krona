"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { SettingsModal, type SettingsTabKey } from "@/components/SettingsModal";

interface SettingsModalContextValue {
  openSettings: (tab?: SettingsTabKey) => void;
  isSettingsOpen: boolean;
}

const SettingsModalContext = createContext<SettingsModalContextValue | null>(null);

/**
 * Fenêtre des paramètres, partagée par la barre du haut (roue crantée, menu de la banque)
 * et l'onglet Paramètres de la barre du bas sur téléphone, où elle s'ouvre en feuille.
 */
export function SettingsModalProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<SettingsTabKey>("budget");

  const openSettings = useCallback((nextTab: SettingsTabKey = "budget") => {
    setTab(nextTab);
    setOpen(true);
  }, []);

  const value = useMemo(
    () => ({ openSettings, isSettingsOpen: open }),
    [openSettings, open]
  );

  return (
    <SettingsModalContext.Provider value={value}>
      {children}
      <SettingsModal open={open} onClose={() => setOpen(false)} initialTab={tab} />
    </SettingsModalContext.Provider>
  );
}

export function useSettingsModal(): SettingsModalContextValue {
  const ctx = useContext(SettingsModalContext);
  if (!ctx) throw new Error("useSettingsModal doit être utilisé dans SettingsModalProvider");
  return ctx;
}
