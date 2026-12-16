"use client";

import { FormEvent, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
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
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: "easeOut" }}
      className={`${MODAL_SURFACE_CLASS} w-full max-w-[360px] space-y-5 p-6`}
    >
      <div className="space-y-1.5">
        <div className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-[#1b1b1e]">
          <Lock className="h-4 w-4 text-[#a0a0a2] stroke-[1.75]" />
        </div>
        <h1 className="pt-2 font-serif text-[26px] font-semibold leading-tight text-[#f5f5f5]">
          krona
        </h1>
        <p className="text-[13px] text-[#8e8e92]">Entre ton mot de passe pour accéder à tes comptes.</p>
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
          className="w-full rounded-[8px] border border-[#2b2b2d] bg-[#121214] px-3 py-2.5 text-[14px] text-[#f5f5f5] placeholder:text-[#6f6f75] focus:border-[#4b4b52] focus:outline-none"
        />
        {error ? (
          <p role="alert" className="text-[12.5px] text-[#ff6908]">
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

      <p className="text-center text-[12px] text-[#6f6f75]">Tu restes connecté un an sur cet appareil.</p>
    </motion.form>
  );
}
