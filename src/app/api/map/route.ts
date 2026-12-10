import { getMapData } from "@/services/catalog";
import { api, cachedJson } from "../_lib/handler";

/**
 * GeoJSON of all companies for the map. The CDN caches it for 5 min and serves
 * it stale for up to a day; the Redis copy is cleared after each sync, so the
 * edge picks up new data within one s-maxage window.
 */
export const GET = api({ name: "map", rpm: 300 }, async (req) => cachedJson(req, await getMapData(), 300));
