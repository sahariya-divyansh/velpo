import { SF_BOUNDS } from "@/domain/company";
import { fetchJson } from "./http";

/** Drops suite/floor parts, which geocoders don't index. */
export function streetOnly(address: string): string {
  return address
    .split(",")
    .map((p) => p.trim())
    .filter((p) => !/^(suite|ste|floor|fl|unit|#)\b/i.test(p))
    .join(", ");
}

export function insideSf(lat: number, lng: number): boolean {
  return lat >= SF_BOUNDS.minLat && lat <= SF_BOUNDS.maxLat && lng >= SF_BOUNDS.minLng && lng <= SF_BOUNDS.maxLng;
}

/** OpenStreetMap Nominatim (free; low volume, admin-only use). Returns null when not found or outside SF. */
export async function geocodeSf(address: string): Promise<{ lat: number; lng: number } | null> {
  const q = encodeURIComponent(streetOnly(address));
  const hits = (await fetchJson(
    `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=us&q=${q}`,
    { timeoutMs: 8000, retries: 1 },
  )) as Array<{ lat: string; lon: string }>;
  const hit = hits[0];
  if (!hit) return null;
  const lat = Number(Number(hit.lat).toFixed(6));
  const lng = Number(Number(hit.lon).toFixed(6));
  return insideSf(lat, lng) ? { lat, lng } : null;
}
