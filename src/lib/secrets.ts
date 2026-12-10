import { createHmac, timingSafeEqual } from "node:crypto";

function appSecret(): string {
  const s = process.env.APP_SECRET;
  if (!s || s.length < 32) throw new Error("APP_SECRET must be set (>= 32 chars)");
  return s;
}

export function hmac(value: string, purpose: string): string {
  return createHmac("sha256", appSecret()).update(`${purpose}:${value}`).digest("base64url");
}

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** One-way, keyed hash of an IP: lets us spot abuse without storing addresses. */
export function ipHash(ip: string): string {
  return hmac(ip, "ip").slice(0, 32);
}
