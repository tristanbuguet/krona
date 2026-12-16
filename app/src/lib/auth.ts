/**
 * Connexion personnelle : un seul mot de passe (KRONA_PASSWORD) et un cookie de session signé
 * (HMAC SHA-256 avec KRONA_SESSION_SECRET), valable un an pour ne pas avoir à se reconnecter.
 * Web Crypto uniquement : utilisable dans le proxy comme dans les routes API.
 */

export const SESSION_COOKIE = "krona_session";
export const SESSION_MAX_AGE_SECONDS = 365 * 24 * 60 * 60;

export type AuthMode = "enabled" | "disabled" | "misconfigured";

/**
 * - enabled : mot de passe et secret configurés.
 * - disabled : rien de configuré hors production (développement local).
 * - misconfigured : production sans configuration, tout reste verrouillé.
 */
export function getAuthMode(): AuthMode {
  const hasPassword = Boolean(process.env.KRONA_PASSWORD?.trim());
  const hasSecret = (process.env.KRONA_SESSION_SECRET?.trim().length ?? 0) >= 32;
  if (hasPassword && hasSecret) return "enabled";
  if (process.env.NODE_ENV !== "production" && !hasPassword && !hasSecret) return "disabled";
  return "misconfigured";
}

const encoder = new TextEncoder();

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function hmac(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  return toHex(await crypto.subtle.sign("HMAC", key, encoder.encode(message)));
}

/** Comparaison en temps constant (évite de deviner le mot de passe au chronomètre). */
export function constantTimeEqual(a: string, b: string): boolean {
  const len = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < len; i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

export async function createSessionToken(
  secret: string,
  nowMs: number = Date.now()
): Promise<string> {
  const expiresAt = Math.floor(nowMs / 1000) + SESSION_MAX_AGE_SECONDS;
  const payload = `v1.${expiresAt}`;
  return `${payload}.${await hmac(secret, payload)}`;
}

export async function verifySessionToken(
  token: string | undefined | null,
  secret: string,
  nowMs: number = Date.now()
): Promise<boolean> {
  if (!token || !secret) return false;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return false;
  const expiresAt = Number(parts[1]);
  if (!Number.isFinite(expiresAt) || expiresAt * 1000 <= nowMs) return false;
  const expected = await hmac(secret, `${parts[0]}.${parts[1]}`);
  return constantTimeEqual(parts[2], expected);
}

/** Chemin de retour après connexion : uniquement un chemin interne. */
export function sanitizeNextPath(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/login")) return "/";
  return next;
}
