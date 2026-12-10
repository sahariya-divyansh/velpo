import { cookies } from "next/headers";
import { db } from "@/db/client";
import { SESSION_TTL_DAYS, userForSession, type SessionUser } from "@/services/auth";

export const SESSION_COOKIE = "velpo_session";

export const sessionCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const, // lax so the emailed sign-in link and normal navigation keep the session
  path: "/",
  maxAge: SESSION_TTL_DAYS * 24 * 60 * 60,
};

/** Current user in server components and server actions. */
export async function currentUser(): Promise<SessionUser | null> {
  return userForSession(db(), (await cookies()).get(SESSION_COOKIE)?.value);
}

function cookieFrom(req: Request, name: string): string | undefined {
  const m = (req.headers.get("cookie") ?? "").match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return m?.[1] ? decodeURIComponent(m[1]) : undefined;
}

/** Current user in route handlers. */
export function userFromRequest(req: Request): Promise<SessionUser | null> {
  return userForSession(db(), cookieFrom(req, SESSION_COOKIE));
}
