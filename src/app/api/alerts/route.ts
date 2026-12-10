import { z } from "zod";
import { db } from "@/db/client";
import { userFromRequest } from "@/lib/session";
import { AccountError, createAlert } from "@/services/account";
import { api, ApiError } from "../_lib/handler";

const Body = z
  .object({
    company: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(80).optional(),
    q: z.string().trim().min(2).max(80).optional(),
    remote: z.boolean().optional(),
  })
  .refine((b) => b.company || b.q, "Choose a company or a search");

export const POST = api({ name: "alerts", rpm: 30 }, async (req) => {
  const u = await userFromRequest(req);
  if (!u) throw new ApiError(401, "unauthorized", "Sign in to create alerts");
  const body = Body.parse(await req.json().catch(() => ({})));
  try {
    const id = await createAlert(db(), u.id, body);
    return Response.json({ ok: true, id }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    if (err instanceof AccountError) throw new ApiError(err.code === "limit" ? 409 : 404, err.code, err.message);
    throw err;
  }
});
