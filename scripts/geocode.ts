/**
 * One-off: geocode data/companies.json addresses via OpenStreetMap Nominatim
 * (free; usage policy: <=1 req/s, identifying User-Agent). Writes lat/lng back.
 * Suite/floor parts are stripped before lookup. Results outside SF are rejected.
 */
import { readFile, writeFile } from "node:fs/promises";
import { SF_BOUNDS } from "@/domain/company";

type Row = { slug: string; address: string; lat?: number; lng?: number; geocodeSource?: string };

const FILE = "data/companies.json";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function streetOnly(address: string): string {
  return address
    .split(",")
    .map((p) => p.trim())
    .filter((p) => !/^(suite|ste|floor|fl)\b/i.test(p))
    .join(", ");
}

async function main() {
  const rows = JSON.parse(await readFile(FILE, "utf8")) as Row[];
  for (const row of rows) {
    if (row.lat && row.lng && !process.argv.includes("--force")) continue;
    const q = streetOnly(row.address);
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=us&q=${encodeURIComponent(q)}`;
    const res = await fetch(url, { headers: { "User-Agent": "velpo-dev/0.1 (geocoding seed data)" } });
    const hits = (await res.json()) as Array<{ lat: string; lon: string }>;
    const hit = hits[0];
    if (!hit) {
      console.error(`no result: ${row.slug} (${q})`);
    } else {
      const lat = Number(hit.lat);
      const lng = Number(hit.lon);
      const inside = lat >= SF_BOUNDS.minLat && lat <= SF_BOUNDS.maxLat && lng >= SF_BOUNDS.minLng && lng <= SF_BOUNDS.maxLng;
      if (!inside) console.error(`outside SF: ${row.slug} ${lat},${lng}`);
      else Object.assign(row, { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)), geocodeSource: "OpenStreetMap Nominatim" });
      console.log(row.slug, lat, lng);
    }
    await sleep(1100);
  }
  await writeFile(FILE, JSON.stringify(rows, null, 2) + "\n");
}

void main();
