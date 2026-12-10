"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ZodError } from "zod";
import { db } from "@/db/client";
import { requireAdmin } from "@/lib/admin-auth";
import { logger } from "@/lib/logger";
import { approveSubmission, rejectSubmission, SubmissionError } from "@/services/submissions";

export type ActionState = { error: string | null };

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
  const actor = await requireAdmin();
  const id = str(form, "submissionId");
  try {
    const slug = await approveSubmission(db(), id, companyFromForm(form), actor, str(form, "note") || undefined);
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
  const actor = await requireAdmin();
  const status = str(form, "status") === "spam" ? "spam" : "rejected";
  try {
    await rejectSubmission(db(), str(form, "submissionId"), status, actor, str(form, "note") || undefined);
  } catch (err) {
    if (!(err instanceof SubmissionError)) throw err;
  }
  redirect(`/admin?done=${status}`);
}
