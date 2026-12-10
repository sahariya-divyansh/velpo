import { z } from "zod";
import { getCompanies } from "@/services/catalog";
import { api, cachedJson, query } from "../_lib/handler";

const Q = z.object({
  bbox: z
    .string()
    .transform((s) => s.split(",").map(Number))
    .pipe(z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90), z.number().min(-180).max(180), z.number().min(-90).max(90)]))
    .optional(),
  status: z.enum(["private", "public", "acquired"]).optional(),
  hiring: z.enum(["true", "false"]).transform((v) => v === "true").optional(),
});

export const GET = api({ name: "companies" }, async (req) => {
  const q = query(req, Q);
  let list = await getCompanies();
  if (q.bbox) {
    const [minLng, minLat, maxLng, maxLat] = q.bbox;
    list = list.filter((c) => c.lng >= minLng && c.lng <= maxLng && c.lat >= minLat && c.lat <= maxLat);
  }
  if (q.status) list = list.filter((c) => c.status === q.status);
  if (q.hiring !== undefined) list = list.filter((c) => (c.openJobs > 0) === q.hiring);
  return cachedJson(req, { items: list }, 300);
});
