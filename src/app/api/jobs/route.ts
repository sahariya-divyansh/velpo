import { z } from "zod";
import { InvalidCursorError } from "@/repositories/read";
import { getJobs } from "@/services/catalog";
import { api, ApiError, cachedJson, query } from "../_lib/handler";

const Q = z.object({
  company: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(80).optional(),
  q: z.string().trim().min(2).max(80).optional(),
  department: z.string().trim().min(1).max(120).optional(),
  remote: z.enum(["true", "false"]).transform((v) => v === "true").optional(),
  cursor: z.string().max(300).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const GET = api({ name: "jobs" }, async (req) => {
  const q = query(req, Q);
  try {
    return cachedJson(req, await getJobs(q), 60, 600);
  } catch (err) {
    if (err instanceof InvalidCursorError) throw new ApiError(400, "invalid_cursor", "Invalid cursor");
    throw err;
  }
});
