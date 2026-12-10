import { createHash, randomBytes } from "node:crypto";

/** 256-bit URL-safe random token. */
export function randomToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Tokens are stored only as SHA-256 hashes, so a database leak doesn't expose usable links or sessions. */
export function sha256(token: string): string {
  return createHash("sha256").update(token).digest("base64url");
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Only same-site relative paths are allowed as post-login redirects (no open redirects). */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/account";
  return next.slice(0, 200);
}
