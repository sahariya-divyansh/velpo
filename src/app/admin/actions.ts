"use server";

import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { ZodError } from "zod";
import { db } from "@/db/client";
import { ADMIN_COOKIE, checkAdminPassword, createSessionToken, requireAdmin, SESSION_TTL_SEC } from "@/lib/admin-auth";
import { logger } from "@/lib/logger";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { approveSubmission, rejectSubmission, SubmissionError } from "@/services/submissions";

export type ActionState = { error: string | null };

const ACTOR = "admin"; // single shared admin until accounts exist (phase 7)

export async function login(_: ActionState, form: FormData): Promise<ActionState> {
  const ip = clientIp(await headers());
  const rl = await rateLimit(`admin_login:${ip}`, 5, 900);
  if (!rl.ok) return { error: "Too many attempts. Wait 15 minutes and try again." };
  if (!checkAdminPassword(String(form.get("password") ?? ""))) {
    logger.warn({ event: "admin_login_failed" }, "admin login failed");
    return { error: "Wrong password." };
  }
  (await cookies()).set(ADMIN_COOKIE, createSessionToken(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: SESSION_TTL_SEC,
  });
  redirect("/admin");
}

export async function logout(): Promise<void> {
  (await cookies()).delete(ADMIN_COOKIE);
  redirect("/admin/login");
}

function str(f: FormData, k: string): string {
  return String(f.get(k) ?? "").trim();
}

function num(f: FormData, k: string): number {
  const v = str(f, k);
  return v === "" ? Number.NaN : Number(v);
}

/** Builds the company record from the review form; validated by CompanyInput inside approveSubmission. */
function companyFromForm(f: FormData) {
  const provider = str(f, "atsProvider");
  const amount = num(f, "valAmount");
  const valuations =
    Number.isFinite(amount) && amount > 0
      ? [{
          amountUsd: Math.round(amount * (str(f, "valUnit") === "M" ? 1e6 : 1e9)),
          asOf: str(f, "valAsOf"),
          kind: str(f, "valKind"),
          round: str(f, "valRound") || null,
          sourceUrl: str(f, "valSource"),
        }]
      : [];
  return {
    slug: str(f, "slug"),
    name: str(f, "name"),
    website: str(f, "website"),
    status: str(f, "status"),
    foundedYear: str(f, "foundedYear") ? Number(str(f, "foundedYear")) : null,
    address: str(f, "address"),
    addressSourceUrl: str(f, "addressSourceUrl"),
    lat: num(f, "lat"),
    lng: num(f, "lng"),
    geocodeSource: str(f, "geocodeSource") || "Manual (admin)",
    ats: provider ? { provider, slug: str(f, "atsSlug") } : null,
    valuations,
  };
}

export async function approve(_: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = str(form, "submissionId");
  try {
    const slug = await approveSubmission(db(), id, companyFromForm(form), ACTOR, str(form, "note") || undefined);
    revalidatePath("/", "layout");
    logger.info({ submission: id, slug }, "submission approved");
  } catch (err) {
    if (err instanceof ZodError) {
      return { error: err.issues.map((i) => `${i.path.join(".") || "form"}: ${i.message}`).join("; ") };
    }
    if (err instanceof SubmissionError) return { error: err.message };
    throw err;
  }
  redirect("/admin?done=approved");
}

export async function reject(form: FormData): Promise<void> {
  await requireAdmin();
  const status = str(form, "status") === "spam" ? "spam" : "rejected";
  try {
    await rejectSubmission(db(), str(form, "submissionId"), status, ACTOR, str(form, "note") || undefined);
  } catch (err) {
    if (!(err instanceof SubmissionError)) throw err;
  }
  redirect(`/admin?done=${status}`);
}
