"use client";

import React, { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Check, RefreshCw, Landmark, AlertCircle } from "lucide-react";
import clsx from "clsx";
import { useAuth } from "./AuthProvider";
import { UserProfile, resolveUserAvatarUrl } from "@/lib/cloudSync";
import { formatBankDisplayName } from "@/lib/bankFormatting";
import { CloseButton } from "./ui/CloseButton";

export function UserAvatar({
  user,
  picture,
  name,
  email,
  size = "sm",
}: {
  user?: Partial<UserProfile> | null;
  picture?: string;
  name?: string;
  email?: string;
  size?: "sm" | "md";
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  const avatarUrl =
    resolveUserAvatarUrl(user) ||
    user?.photoURL ||
    user?.user_metadata?.avatar_url ||
    user?.user_metadata?.picture ||
    user?.image ||
    picture;

  const resolvedName = name || user?.name || "";
  const resolvedEmail = email || user?.email || "";

  const initials = React.useMemo(() => {
    const source = (resolvedName || resolvedEmail || "TR").trim();
    const parts = source.split(/\s+/);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return source.slice(0, 2).toUpperCase();
  }, [resolvedName, resolvedEmail]);

  const sizeClasses = size === "md" ? "w-9 h-9 text-xs" : "w-6 h-6 text-[10px]";
  const showImg = Boolean(avatarUrl && failedUrl !== avatarUrl);

  return (
    <div
      className={clsx(
        sizeClasses,
        "relative rounded-full overflow-hidden ring-1 ring-black/10 dark:ring-white/20 shrink-0 select-none flex items-center justify-center bg-foreground text-background font-semibold font-sans tracking-tight"
      )}
    >
      {showImg ? (
        <img
          src={avatarUrl}
          alt={resolvedName || "Espace personnel"}
          onError={() => setFailedUrl(avatarUrl || null)}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover rounded-full"
        />
      ) : (
        <span>{initials}</span>
      )}
    </div>
  );
}

interface AccountPopoverProps {
  isOpen: boolean;
  onClose: () => void;
}

export function AccountPopover({ isOpen, onClose }: AccountPopoverProps) {
  const popoverRef = useRef<HTMLDivElement>(null);
  const { user, syncStatus, triggerCloudSync } = useAuth();
  const [linkedBankName, setLinkedBankName] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    try {
      const storedBank = localStorage.getItem("krona_bank_session_v1");
      if (storedBank) {
        const parsedBank = JSON.parse(storedBank);
        if (parsedBank && parsedBank.sessionId) {
          setLinkedBankName(
            formatBankDisplayName(parsedBank.aspspName, parsedBank.accounts?.[0]?.name)
          );
        } else {
          setLinkedBankName(null);
        }
      } else {
        setLinkedBankName(null);
      }
    } catch {
      setLinkedBankName(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        popoverRef.current &&
        target &&
        !popoverRef.current.contains(target) &&
        !target.closest("#sidebar-account-btn")
      ) {
        onClose();
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    const timer = setTimeout(() => {
      document.addEventListener("mousedown", handleClickOutside);
      document.addEventListener("touchstart", handleClickOutside);
      document.addEventListener("keydown", handleKeyDown);
    }, 10);

    return () => {
      clearTimeout(timer);
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("touchstart", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          ref={popoverRef}
          role="dialog"
          aria-label="Espace personnel et synchronisation"
          initial={{ opacity: 0, x: -8, scale: 0.96 }}
          animate={{ opacity: 1, x: 0, scale: 1 }}
          exit={{ opacity: 0, x: -8, scale: 0.96 }}
          transition={{ type: "spring", stiffness: 420, damping: 30 }}
          className="absolute left-full bottom-0 ml-3 w-80 shrink-0 bg-card/95 backdrop-blur-2xl border border-border shadow-[0_25px_50px_-12px_rgba(0,0,0,0.5),inset_0_1px_0_0_rgba(255,255,255,0.08)] rounded-2xl p-3.5 z-[101] overflow-hidden select-none font-sans flex flex-col"
        >
          <div className="flex flex-col gap-2.5 shrink-0">
            {/* En-tête Profil + Croix de fermeture */}
            <div className="flex items-center justify-between gap-2 px-1 pt-0.5 shrink-0">
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <UserAvatar
                  user={user}
                  picture={user.picture}
                  name={user.name}
                  email={user.email}
                  size="md"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-foreground tracking-tight truncate font-sans">
                    {user.name}
                  </div>
                  <div className="text-xs text-muted-foreground truncate font-sans mt-0.5">
                    {user.email}
                  </div>
                </div>
              </div>

              <CloseButton onClick={onClose} iconSize={15} />
            </div>

            {/* Statut de synchronisation Cloud */}
            <div className="min-h-[44px] h-[44px] rounded-xl bg-muted/60 border border-border px-3 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <span className="w-4 h-4 flex items-center justify-center shrink-0">
                  {syncStatus === "syncing" ? (
                    <RefreshCw size={13} className="text-muted-foreground animate-spin" />
                  ) : syncStatus === "error" ? (
                    <AlertCircle size={13} className="text-rose-500" />
                  ) : (
                    <span className="w-2 h-2 rounded-full bg-emerald-500 dark:bg-emerald-400 block" />
                  )}
                </span>
                <span className="text-xs font-medium text-foreground truncate leading-none font-sans">
                  {syncStatus === "syncing"
                    ? "Synchronisation..."
                    : syncStatus === "error"
                      ? "Sauvegarde locale active"
                      : "Données synchronisées"}
                </span>
              </div>

              <button
                type="button"
                onClick={() => triggerCloudSync("merge")}
                title="Synchroniser maintenant"
                aria-label="Synchroniser maintenant"
                className="h-6 min-w-[62px] px-2 rounded-full bg-card hover:bg-black/[0.04] dark:hover:bg-white/[0.06] border border-border text-xs font-medium text-muted-foreground hover:text-foreground active:scale-95 transition-all flex items-center justify-center gap-1 cursor-pointer shrink-0 font-sans"
              >
                <span className="w-3 h-3 flex items-center justify-center shrink-0">
                  {syncStatus === "syncing" ? (
                    <RefreshCw size={10} className="animate-spin" />
                  ) : (
                    <Check size={11} className="text-emerald-500 dark:text-emerald-400" />
                  )}
                </span>
                <span className="leading-none">Cloud</span>
              </button>
            </div>

            {linkedBankName && (
              <div className="rounded-xl bg-muted/40 border border-border px-3 py-2 flex items-center gap-2 text-xs text-muted-foreground shrink-0 font-sans">
                <Landmark size={13} className="text-foreground shrink-0" />
                <span className="truncate">{linkedBankName} · connecté</span>
              </div>
            )}

            {/* Pied de popover */}
            <div className="flex items-center justify-between gap-2 px-1 pt-1 shrink-0">
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground font-sans">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 block shrink-0" />
                <span className="truncate">Mode personnel dédié</span>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="h-7 px-3 bg-muted hover:bg-muted/80 text-foreground rounded-full text-xs font-medium transition-all select-none active:scale-[0.98] cursor-pointer font-sans shrink-0"
              >
                Fermer
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
