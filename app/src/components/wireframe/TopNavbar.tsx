"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, Calendar, Landmark, Settings } from "lucide-react";
import { NAV_ITEMS, getPageTitle, isNavItemActive } from "./navItems";
import { usePeriod } from "@/components/PeriodProvider";
import { useSettings } from "@/components/SettingsProvider";
import { useBankSync, useFinance } from "@/components/FinanceProvider";
import { useSettingsModal } from "@/components/SettingsModalProvider";
import type { SettingsTabKey } from "@/components/SettingsModal";
import { BankMenuPopover } from "@/components/wireframe/BankMenuPopover";
import { useBankRefreshQuota } from "@/components/finance/useBankRefreshQuota";
import { POPOVER_MOTION } from "@/lib/chartMotion";

function KronaLogo({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      className={className}
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <mask
        id="navbar_krona_mask"
        style={{ maskType: "alpha" }}
        maskUnits="userSpaceOnUse"
        x="0"
        y="0"
        width="48"
        height="48"
      >
        <rect width="48" height="48" fill="#D9D9D9" />
      </mask>
      <g mask="url(#navbar_krona_mask)">
        <path
          d="M23.2335 4.16299L31.7073 4.15991C31.4734 5.06138 31.1832 6.09483 30.8764 6.97572C30.1612 9.01702 29.2238 10.9732 28.0811 12.809C23.2291 20.5663 15.0014 24.8882 6.19107 26.485C6.55881 26.498 7.66306 26.3771 8.06439 26.3262C12.1265 25.812 16.0894 24.5393 19.7264 22.6791C27.3158 18.7973 32.5755 12.27 35.1642 4.16286L41.8804 4.16192L41.8784 8.71949C41.8778 10.2935 42.023 10.2165 41.3689 11.6459C37.9432 19.1315 30.5631 23.7696 23.0482 26.3872C20.5489 27.2392 17.9961 27.9243 15.4064 28.4386C15.8156 28.4593 16.3174 28.4463 16.7327 28.4461L19.0955 28.444C19.3018 28.4453 19.6022 28.4513 19.8052 28.4373C20.2254 28.4084 20.7343 28.2817 21.1481 28.1845C22.0767 27.9662 22.9981 27.7181 23.9109 27.4407C30.6382 25.4471 37.1473 22.1025 41.8911 16.8256C41.8668 17.1161 41.8804 17.5995 41.8804 17.9052L41.881 19.833C41.881 22.145 41.912 24.5319 41.881 26.8364C41.4741 27.2215 40.9507 27.6181 40.5006 27.9508C38.1977 29.6266 35.64 30.9189 32.926 31.7778C32.0348 32.0631 31.0969 32.2797 30.1875 32.4927C30.3673 32.5002 30.5666 32.4996 30.7471 32.4959C31.8072 32.4746 32.8894 32.5276 33.9465 32.4877C34.1433 32.9524 34.3337 33.5115 34.5164 33.9912L35.5438 36.6707L38.022 43.1516C37.126 43.1673 36.1987 43.1559 35.3009 43.1561L30.3568 43.1568C30.0538 42.5296 29.7815 41.8759 29.503 41.2375L28.3274 38.5546C27.663 37.0299 26.9362 35.4697 26.3006 33.9391L5.89478 33.9395L5.89686 22.9505C11.2806 21.8278 16.1931 19.0601 19.3992 14.5111C21.536 11.4794 22.8502 7.84619 23.2335 4.16299Z"
          fill="currentColor"
        />
      </g>
    </svg>
  );
}

export function TopNavbar() {
  const pathname = usePathname();
  const pageTitle = getPageTitle(pathname);
  const { selectedMonth, setSelectedMonth } = usePeriod();
  const { settings } = useSettings();
  const { availableMonths, accounts, bankSession, isLoading } = useFinance();
  const refreshQuota = useBankRefreshQuota(bankSession, settings.bankRefreshesRemaining);
  const {
    isSyncingBank,
    bankSyncError,
    bankSyncWarnings,
    consentDaysLeft,
    refreshBank,
    connectBank,
    disconnectBank,
  } = useBankSync();

  const [monthMenuOpen, setMonthMenuOpen] = useState(false);
  const [bankMenuOpen, setBankMenuOpen] = useState(false);
  const { openSettings: openSettingsModal } = useSettingsModal();
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        setMonthMenuOpen(false);
      }
    }
    function handleEscape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMonthMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, []);

  const currentOption =
    availableMonths.find((opt) => opt.key === selectedMonth) ??
    availableMonths[0];

  function openSettings(tab: SettingsTabKey) {
    setMonthMenuOpen(false);
    setBankMenuOpen(false);
    openSettingsModal(tab);
  }

  return (
      <header className="relative z-30 shrink-0 w-full border-b border-[#262629] bg-background pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex h-[60px] w-full max-w-[1920px] items-center justify-between gap-3 px-4 sm:px-6 md:h-[72px] lg:px-8">
          {/* Left group: Logo + Navigation tabs */}
          <div className="flex min-w-0 items-center gap-6 sm:gap-9">
            <Link
              href="/"
              className="flex min-w-0 items-center gap-2 text-foreground"
            >
              <KronaLogo className="h-[22px] w-[22px] shrink-0 text-foreground" />
              {/* Téléphone : titre de la page à la place du nom (les onglets sont en bas d'écran) */}
              {pageTitle && (
                <h1 className="truncate font-serif text-[21px] font-normal leading-none tracking-[-0.01em] text-foreground md:hidden">
                  {pageTitle}
                </h1>
              )}
              <span
                className={`font-serif text-[21px] font-normal leading-none tracking-[-0.01em] text-foreground ${
                  pageTitle ? "hidden md:inline" : ""
                }`}
              >
                krona
              </span>
            </Link>

            {/* Sur téléphone, les onglets passent dans la barre du bas (BottomTabBar) */}
            <nav
              aria-label="Navigation principale"
              className="hidden items-center gap-2 md:flex"
            >
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = isNavItemActive(item.href, pathname);

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-label={item.label}
                    title={item.label}
                    className={`flex items-center gap-2 rounded-[8px] px-3 py-2.5 text-sm font-medium lg:px-3.5 transition-colors duration-200 ${
                      isActive
                        ? "bg-control text-foreground"
                        : "text-[#a2a2a4] hover:bg-control hover:text-foreground"
                    }`}
                  >
                    <Icon className="h-4 w-4 stroke-[1.75]" />
                    {/* Tablette : icônes seules, pour laisser la place au mois et à la banque */}
                    <span className="hidden lg:inline">{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          {/* Right group: Period Selector + Bank sync pill */}
          <div className="flex items-center gap-2 shrink-0 sm:gap-2.5">
            {/* Period Selector */}
            <div className="relative" ref={dropdownRef}>
              <button
                type="button"
                onClick={() => {
                  setBankMenuOpen(false);
                  setMonthMenuOpen((prev) => !prev);
                }}
                aria-expanded={monthMenuOpen}
                className="flex items-center gap-2 rounded-[8px] bg-control px-3.5 py-2 text-[13px] font-medium text-foreground transition-colors duration-200 hover:bg-control-hover active:scale-[0.98] cursor-pointer"
              >
                {/* Téléphone : sans icône, pour laisser la place au titre de la page */}
                <Calendar className="hidden h-3.5 w-3.5 text-muted-foreground stroke-[1.75] sm:block" />
                <span>{currentOption?.pill ?? "Ce mois-ci"}</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 text-muted-foreground stroke-[1.75] transition-transform duration-200 ${
                    monthMenuOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              <AnimatePresence>
                {monthMenuOpen && (
                  <motion.div
                    {...POPOVER_MOTION}
                    style={{ transformOrigin: "top right" }}
                    className="absolute right-0 z-30 mt-2 max-h-72 w-48 overflow-y-auto no-scrollbar rounded-[10px] border border-[#363639] bg-surface-raised p-1 shadow-xl"
                  >
                    {availableMonths.map((opt) => {
                      const isSelected = opt.key === selectedMonth;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => {
                            setSelectedMonth(opt.key);
                            setMonthMenuOpen(false);
                          }}
                          className={`flex w-full items-center justify-between rounded-[7px] px-3 py-2 text-left text-[13px] transition-colors duration-150 cursor-pointer ${
                            isSelected
                              ? "bg-control font-medium text-foreground"
                              : "text-muted-foreground hover:bg-control hover:text-foreground"
                          }`}
                        >
                          <span>{opt.label}</span>
                          {isSelected && (
                            <span className="h-1.5 w-1.5 rounded-full bg-positive" />
                          )}
                        </button>
                      );
                    })}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Bank Sync Pill + Anchored Pop-in */}
            <div className="relative">
              {/* Téléphone : bouton carré, pastille d'état dans le coin */}
              <button
                type="button"
                disabled={!settings.bankConnected && isSyncingBank}
                aria-label={
                  settings.bankConnected
                    ? `${bankSession?.aspspName || "BoursoBank"} · ${isSyncingBank ? "Synchro…" : settings.bankLastSyncTime}`
                    : "Connecter BoursoBank"
                }
                aria-expanded={settings.bankConnected ? bankMenuOpen : undefined}
                data-bank-status-pill="true"
                onClick={() => {
                  if (!settings.bankConnected) {
                    void connectBank();
                    return;
                  }
                  setMonthMenuOpen(false);
                  setBankMenuOpen((prev) => !prev);
                }}
                className="relative flex h-[36px] w-[36px] items-center justify-center rounded-[8px] bg-control text-muted-foreground transition-colors duration-200 active:scale-[0.96] cursor-pointer sm:hidden"
              >
                <Landmark className="h-4 w-4 stroke-[1.75]" />
                <span
                  aria-hidden="true"
                  className={`absolute right-[6px] top-[6px] h-[7px] w-[7px] rounded-full ring-2 ring-control ${
                    !settings.bankConnected
                      ? "bg-[#5a5a60]"
                      : bankSyncError
                        ? "bg-negative"
                        : bankSyncWarnings.length > 0
                          ? "bg-amber-400"
                          : "bg-positive"
                  } ${isSyncingBank || isLoading ? "animate-pulse" : ""}`}
                />
              </button>

              {settings.bankConnected ? (
                <button
                  type="button"
                  data-bank-status-pill="true"
                  aria-expanded={bankMenuOpen}
                  onClick={() => {
                    setMonthMenuOpen(false);
                    setBankMenuOpen((prev) => !prev);
                  }}
                  className="hidden items-center gap-2 rounded-[8px] bg-control px-3.5 py-2 text-[13px] font-medium text-foreground transition-colors duration-200 hover:bg-control-hover active:scale-[0.98] cursor-pointer sm:flex"
                >
                  <span
                    aria-hidden="true"
                    className={`h-2 w-2 rounded-full ${
                      bankSyncError
                        ? "bg-negative"
                        : bankSyncWarnings.length > 0
                          ? "bg-amber-400"
                          : "bg-positive"
                    } ${isSyncingBank || isLoading ? "animate-pulse" : ""}`}
                  />
                  <span className="tabular-nums">
                    {bankSession?.aspspName || "BoursoBank"} ·{" "}
                    {isSyncingBank ? "Synchro…" : settings.bankLastSyncTime}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isSyncingBank}
                  onClick={() => void connectBank()}
                  className="hidden items-center gap-2 rounded-[8px] bg-foreground px-3.5 py-2 text-[13px] font-medium text-background transition-opacity duration-200 hover:opacity-90 active:scale-[0.98] disabled:opacity-60 cursor-pointer sm:flex"
                >
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 rounded-full bg-background/40"
                  />
                  <span>
                    {isSyncingBank ? "Connexion…" : "Connecter BoursoBank"}
                  </span>
                </button>
              )}

              <BankMenuPopover
                isOpen={bankMenuOpen && settings.bankConnected}
                onClose={() => setBankMenuOpen(false)}
                bankName={bankSession?.aspspName || "BoursoBank"}
                accountSummary={
                  accounts.length > 0
                    ? accounts.map((a) => a.name).join(" · ")
                    : "Aucun sous-compte détecté"
                }
                consentDaysLeft={consentDaysLeft}
                lastSyncTime={settings.bankLastSyncTime}
                remainingRefreshes={refreshQuota.remaining}
                refreshLimit={refreshQuota.limit}
                nextRefreshAt={refreshQuota.resetAt}
                isSyncing={isSyncingBank}
                syncError={bankSyncError}
                syncWarnings={bankSyncWarnings}
                onRefresh={() => void refreshBank()}
                onOpenSettings={() => openSettings("bank")}
                onDisconnect={() => void disconnectBank()}
              />
            </div>

            {/* Roue crantée à partir de la tablette (onglet Paramètres de la barre du bas sur téléphone) */}
            <button
              type="button"
              onClick={() => openSettings("budget")}
              aria-label="Ouvrir les paramètres"
              title="Paramètres"
              className="hidden h-[36px] w-[36px] items-center justify-center rounded-[8px] bg-control text-muted-foreground transition-colors duration-200 hover:bg-control-hover hover:text-foreground active:scale-[0.98] cursor-pointer md:flex"
            >
              <Settings className="h-4 w-4 stroke-[1.75]" />
            </button>
          </div>
        </div>
      </header>
  );
}
