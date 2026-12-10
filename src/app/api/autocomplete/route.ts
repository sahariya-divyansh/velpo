import { z } from "zod";
import { autocomplete } from "@/services/catalog";
import { api, cachedJson, query } from "../_lib/handler";

const Q = z.object({
  q: z.string().trim().min(1).max(60),
  limit: z.coerce.number().int().min(1).max(10).default(8),
});

export const GET = api({ name: "autocomplete", rpm: 600 }, async (req) => {
  const q = query(req, Q);
  return cachedJson(req, { items: await autocomplete(q.q, q.limit) }, 300, 3_600);
});
