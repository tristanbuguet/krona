"use client";

import { createContext, useContext, useState, ReactNode } from "react";
import { MotionConfig } from "framer-motion";
import type { MonthKey } from "@/lib/financeTypes";

interface PeriodContextValue {
  selectedMonth: MonthKey;
  setSelectedMonth: (month: MonthKey) => void;
}

const PeriodContext = createContext<PeriodContextValue | null>(null);

export function PeriodProvider({ children }: { children: ReactNode }) {
  const [selectedMonth, setSelectedMonth] = useState<MonthKey>("2026-04");

  return (
    <MotionConfig reducedMotion="user">
      <PeriodContext.Provider value={{ selectedMonth, setSelectedMonth }}>
        {children}
      </PeriodContext.Provider>
    </MotionConfig>
  );
}

export function usePeriod(): PeriodContextValue {
  const ctx = useContext(PeriodContext);
  if (!ctx) {
    throw new Error("usePeriod must be used within a PeriodProvider");
  }
  return ctx;
}
