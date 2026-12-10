"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/db/client";
import { logger } from "@/lib/logger";
import { currentUser, SESSION_COOKIE, sessionCookieOptions } from "@/lib/session";
import { deleteAlert, unsaveJob, unsubscribe } from "@/services/account";
import { consumeLogin, deleteAccount, endSession } from "@/services/auth";

export type FormState = { error: string | null };

/** Confirms a sign-in link (POST, so link scanners that prefetch emails can't use up the token). */
export async function confirmSignIn(_: FormState, form: FormData): Promise<FormState> {
  const r = await consumeLogin(db(), String(form.get("token") ?? ""));
  if (!r) return { error: "This sign-in link has expired or was already used. Request a new one." };
  (await cookies()).set(SESSION_COOKIE, r.sessionToken, sessionCookieOptions);
  logger.info({ event: "sign_in", role: r.user.role }, "signed in");
  redirect(r.next);
}

export async function signOut(): Promise<void> {
  const jar = await cookies();
  await endSession(db(), jar.get(SESSION_COOKIE)?.value);
  jar.delete(SESSION_COOKIE);
  redirect("/");
}

async function userOrLogin() {
  const u = await currentUser();
  if (!u) redirect("/login?next=/account");
  return u;
}

export async function removeSavedJob(form: FormData): Promise<void> {
  const u = await userOrLogin();
  await unsaveJob(db(), u.id, String(form.get("jobId") ?? ""));
  revalidatePath("/account");
}

export async function removeAlert(form: FormData): Promise<void> {
  const u = await userOrLogin();
  await deleteAlert(db(), u.id, String(form.get("alertId") ?? ""));
  revalidatePath("/account");
}

export async function removeAccount(_: FormState, form: FormData): Promise<FormState> {
  const u = await userOrLogin();
  if (form.get("confirm") !== "delete") return { error: "Type “delete” to confirm." };
  await deleteAccount(db(), u.id);
  (await cookies()).delete(SESSION_COOKIE);
  logger.info({ event: "account_deleted" }, "account deleted");
  redirect("/?account=deleted");
}

export async function confirmUnsubscribe(_: FormState, form: FormData): Promise<FormState> {
  const ok = await unsubscribe(db(), String(form.get("token") ?? ""));
  return ok ? { error: null } : { error: "This unsubscribe link isn’t valid." };
}
