import { z } from "zod";
import { db } from "@/db/client";
import { logger } from "@/lib/logger";
import { requestLogin } from "@/services/auth";
import { api } from "../../_lib/handler";

const Body = z.object({ email: z.string().trim().email().max(254), next: z.string().max(200).optional() });

/** Sends a sign-in link. Always 202 for a valid address (doesn't reveal whether an account exists). */
export const POST = api({ name: "auth_request", rpm: 5, windowSec: 900 }, async (req) => {
  const body = Body.parse(await req.json().catch(() => ({})));
  try {
    await requestLogin(db(), body.email, body.next);
  } catch (err) {
    logger.error({ err: err instanceof Error ? err.message : String(err) }, "sign-in email failed");
    return Response.json({ error: { code: "email_failed", message: "We couldn’t send the email. Try again in a minute." } }, { status: 503 });
  }
  return Response.json({ ok: true }, { status: 202, headers: { "Cache-Control": "no-store" } });
});
