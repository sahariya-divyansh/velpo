import { z } from "zod";
import { db } from "@/db/client";
import { userFromRequest } from "@/lib/session";
import { AccountError, saveJob, unsaveJob } from "@/services/account";
import { api, ApiError } from "../_lib/handler";

const Body = z.object({ jobId: z.string().uuid() });

async function requireUser(req: Request) {
  const u = await userFromRequest(req);
  if (!u) throw new ApiError(401, "unauthorized", "Sign in to save jobs");
  return u;
}

export const POST = api({ name: "saved_jobs", rpm: 60 }, async (req) => {
  const u = await requireUser(req);
  const { jobId } = Body.parse(await req.json().catch(() => ({})));
  try {
    await saveJob(db(), u.id, jobId);
  } catch (err) {
    if (err instanceof AccountError) throw new ApiError(err.code === "limit" ? 409 : 404, err.code, err.message);
    throw err;
  }
  return Response.json({ ok: true }, { status: 201, headers: { "Cache-Control": "no-store" } });
});

export const DELETE = api({ name: "saved_jobs", rpm: 60 }, async (req) => {
  const u = await requireUser(req);
  const jobId = z.string().uuid().parse(new URL(req.url).searchParams.get("jobId"));
  await unsaveJob(db(), u.id, jobId);
  return new Response(null, { status: 204 });
});
