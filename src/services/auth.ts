import { and, eq, gt, isNull, lt, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { loginTokens, sessions, users } from "@/db/schema";
import { escapeHtml, sendEmail } from "@/lib/email";
import { logger } from "@/lib/logger";
import { siteUrl } from "@/lib/site";
import { normalizeEmail, randomToken, safeNext, sha256 } from "@/lib/tokens";

export const LOGIN_TOKEN_TTL_MIN = 15;
export const SESSION_TTL_DAYS = 30;

export type SessionUser = { id: string; email: string; role: "user" | "admin" };

function adminEmails(): Set<string> {
  return new Set((process.env.ADMIN_EMAILS ?? "").split(",").map(normalizeEmail).filter(Boolean));
}

/**
 * Emails a single-use sign-in link. Callers always show the same response
 * whether or not the address has an account (no account enumeration).
 */
export async function requestLogin(db: Db, rawEmail: string, next?: string): Promise<void> {
  const email = normalizeEmail(rawEmail);
  // At most 3 links per address per 15 minutes, so the form can't be used to spam someone.
  const [recent] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(loginTokens)
    .where(and(eq(loginTokens.email, email), gt(loginTokens.createdAt, sql`now() - interval '15 minutes'`)));
  if ((recent?.n ?? 0) >= 3) {
    logger.warn({ event: "login_link_throttled" }, "login link throttled");
    return;
  }
  const token = randomToken();
  await db.insert(loginTokens).values({
    tokenHash: sha256(token),
    email,
    next: safeNext(next),
    expiresAt: sql`now() + make_interval(mins => ${LOGIN_TOKEN_TTL_MIN})`,
  });
  const link = new URL(`/auth/verify?token=${token}`, siteUrl()).toString();
  await sendEmail({
    to: email,
    subject: "Your Velpo sign-in link",
    text: `Sign in to Velpo:\n\n${link}\n\nThe link works once and expires in ${LOGIN_TOKEN_TTL_MIN} minutes. If you didn’t ask for it, ignore this email.`,
    html: `<p><a href="${escapeHtml(link)}">Sign in to Velpo</a></p><p>The link works once and expires in ${LOGIN_TOKEN_TTL_MIN} minutes. If you didn’t ask for it, ignore this email.</p>`,
  });
}

/** Consumes a sign-in token atomically. Returns a new session token, or null if invalid/expired/used. */
export async function consumeLogin(db: Db, token: string): Promise<{ sessionToken: string; next: string; user: SessionUser } | null> {
  if (!token || token.length > 100) return null;
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(loginTokens)
      .set({ usedAt: sql`now()` })
      .where(and(eq(loginTokens.tokenHash, sha256(token)), isNull(loginTokens.usedAt), gt(loginTokens.expiresAt, sql`now()`)))
      .returning({ email: loginTokens.email, next: loginTokens.next });
    if (!row) return null;

    const role = adminEmails().has(row.email) ? "admin" : "user";
    const [user] = await tx
      .insert(users)
      .values({ email: row.email, role, lastLoginAt: sql`now()` })
      .onConflictDoUpdate({ target: users.email, set: { role, lastLoginAt: sql`now()` } })
      .returning({ id: users.id, email: users.email, role: users.role });
    if (!user) throw new Error("user upsert failed");

    const sessionToken = randomToken();
    await tx.insert(sessions).values({
      tokenHash: sha256(sessionToken),
      userId: user.id,
      expiresAt: sql`now() + make_interval(days => ${SESSION_TTL_DAYS})`,
    });
    return { sessionToken, next: safeNext(row.next), user };
  });
}

export async function userForSession(db: Db, sessionToken: string | undefined): Promise<SessionUser | null> {
  if (!sessionToken || sessionToken.length > 100) return null;
  const [u] = await db
    .select({ id: users.id, email: users.email, role: users.role })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, sha256(sessionToken)), gt(sessions.expiresAt, sql`now()`)));
  return u ?? null;
}

export async function endSession(db: Db, sessionToken: string | undefined): Promise<void> {
  if (sessionToken) await db.delete(sessions).where(eq(sessions.tokenHash, sha256(sessionToken)));
}

/** Deletes the account and everything tied to it (sessions, saved jobs, alerts cascade). */
export async function deleteAccount(db: Db, userId: string): Promise<void> {
  await db.delete(users).where(eq(users.id, userId));
}

export async function pruneAuth(db: Db): Promise<void> {
  await db.delete(loginTokens).where(lt(loginTokens.expiresAt, sql`now() - interval '1 day'`));
  await db.delete(sessions).where(lt(sessions.expiresAt, sql`now()`));
}
