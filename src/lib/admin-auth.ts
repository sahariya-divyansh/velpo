import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { hmac, safeEqual } from "./secrets";

export const ADMIN_COOKIE = "velpo_admin";
export const SESSION_TTL_SEC = 8 * 60 * 60;

/** Signed, expiring token: `<expiryEpochSec>.<hmac>`. Stateless, so any instance can verify it. */
export function createSessionToken(now = Date.now()): string {
  const exp = Math.floor(now / 1000) + SESSION_TTL_SEC;
  return `${exp}.${hmac(String(exp), "admin-session")}`;
}

export function verifySessionToken(token: string | undefined, now = Date.now()): boolean {
  if (!token) return false;
  const [expStr, sig] = token.split(".");
  if (!expStr || !sig || !/^\d+$/.test(expStr)) return false;
  if (Number(expStr) * 1000 <= now) return false;
  return safeEqual(sig, hmac(expStr, "admin-session"));
}

export function checkAdminPassword(input: string): boolean {
  const pw = process.env.ADMIN_PASSWORD;
  if (!pw || pw.length < 16) return false; // admin disabled until configured
  return safeEqual(hmac(input, "admin-pw"), hmac(pw, "admin-pw"));
}

export async function isAdmin(): Promise<boolean> {
  return verifySessionToken((await cookies()).get(ADMIN_COOKIE)?.value);
}

/** For admin pages and server actions: redirects to login when not signed in. */
export async function requireAdmin(): Promise<void> {
  if (!(await isAdmin())) redirect("/admin/login");
}

/** For admin route handlers. */
export function isAdminRequest(req: Request): boolean {
  const cookie = req.headers.get("cookie") ?? "";
  const m = cookie.match(new RegExp(`(?:^|;\\s*)${ADMIN_COOKIE}=([^;]+)`));
  return verifySessionToken(m?.[1] ? decodeURIComponent(m[1]) : undefined);
}
