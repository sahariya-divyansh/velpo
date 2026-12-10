import { z } from "zod";
import { isAdminRequest } from "@/lib/admin-auth";
import { geocodeSf } from "@/lib/geocode";
import { api, ApiError, query } from "../../_lib/handler";

const Q = z.object({ address: z.string().trim().min(5).max(200) });

/** Admin: look up coordinates for an SF address (OpenStreetMap Nominatim). */
export const GET = api({ name: "admin_geocode", rpm: 30 }, async (req) => {
  if (!(await isAdminRequest(req))) throw new ApiError(401, "unauthorized", "Sign in as admin");
  const { address } = query(req, Q);
  const hit = await geocodeSf(address);
  if (!hit) throw new ApiError(404, "not_found", "No San Francisco match for that address");
  return Response.json({ ...hit, source: "OpenStreetMap Nominatim" }, { headers: { "Cache-Control": "no-store" } });
});
