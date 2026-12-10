import { timingSafeEqual } from "node:crypto";
import { revalidatePath } from "next/cache";
import { invalidateAll } from "@/lib/cache";
import { logger } from "@/lib/logger";
import { resetAutocomplete } from "@/services/catalog";
import { api, ApiError } from "../_lib/handler";

function authorized(req: Request): boolean {
  const secret = process.env.REVALIDATE_SECRET;
  const header = req.headers.get("authorization") ?? "";
  if (!secret || secret.length < 32) return false;
  const a = Buffer.from(header);
  const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Called by the sync worker after each run: clears Redis and regenerates ISR pages. */
export const POST = api({ name: "revalidate", rpm: 10 }, async (req) => {
  if (!authorized(req)) throw new ApiError(401, "unauthorized", "Unauthorized");
  const cleared = await invalidateAll();
  resetAutocomplete();
  revalidatePath("/", "layout");
  logger.info({ cleared }, "revalidated");
  return Response.json({ ok: true, cleared }, { headers: { "Cache-Control": "no-store" } });
});
