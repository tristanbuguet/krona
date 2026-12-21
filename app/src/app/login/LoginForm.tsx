"use client";

import { FormEvent, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import { CHART_EASE } from "@/lib/chartMotion";
import { Loader2, Lock } from "lucide-react";
import { MODAL_BUTTON_PRIMARY_CLASS, MODAL_SURFACE_CLASS } from "@/components/ui/Modal";
import { sanitizeNextPath } from "@/lib/auth";

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!password || isSubmitting) return;
    setIsSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(data?.error || "Connexion impossible.");
        setPassword("");
        return;
      }
      router.replace(sanitizeNextPath(searchParams.get("next")));
      router.refresh();
    } catch {
      setError("Connexion impossible. Vérifie ta connexion internet.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <motion.form
      onSubmit={handleSubmit}
      initial={{ opacity: 0, y: 8, filter: "blur(6px)" }}
      animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
      transition={{ duration: 0.2, ease: CHART_EASE }}
      className={`${MODAL_SURFACE_CLASS} w-full max-w-[360px] space-y-5 p-6`}
    >
      <div className="space-y-1.5">
        <div className="flex h-9 w-9 items-center justify-center rounded-[8px] bg-control">
          <Lock className="h-4 w-4 text-muted-foreground stroke-[1.75]" />
        </div>
        <h1 className="pt-2 font-serif text-[28px] font-semibold leading-tight text-foreground">
          krona
        </h1>
        <p className="text-[13px] text-subtle">Entre ton mot de passe pour accéder à tes comptes.</p>
      </div>

      <div className="space-y-2">
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoFocus
          autoComplete="current-password"
          placeholder="Mot de passe"
          aria-label="Mot de passe"
          className="w-full rounded-[8px] border border-transparent bg-control px-3 py-2.5 text-[14px] text-foreground placeholder:text-faint focus:border-line-strong focus:outline-none"
        />
        {error ? (
          <p role="alert" className="text-[12px] text-negative">
            {error}
          </p>
        ) : null}
      </div>

      <button
        type="submit"
        disabled={!password || isSubmitting}
        className={`${MODAL_BUTTON_PRIMARY_CLASS} flex w-full items-center justify-center gap-2 py-2.5`}
      >
        {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
        Se connecter
      </button>

      <p className="text-center text-[12px] text-faint">Tu restes connecté un an sur cet appareil.</p>
    </motion.form>
  );
}
