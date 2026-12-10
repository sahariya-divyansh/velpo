import { cached } from "@/lib/cache";
import { Trie } from "@/lib/trie";
import {
  autocompleteSource, getCompany, listCompanies, searchJobs, type CompanySummary, type JobQuery,
} from "@/repositories/read";

const LONG = { ttl: 300, stale: 86_400 };
const SHORT = { ttl: 60, stale: 3_600 };

export const getCompanies = () => cached("companies:all", LONG, () => listCompanies());

export const getCompanyDetail = (slug: string) => cached(`company:${slug}`, LONG, () => getCompany(slug));

export function getJobs(q: JobQuery) {
  const key = `jobs:${JSON.stringify([q.company ?? "", q.q?.toLowerCase() ?? "", q.remote ?? "", q.department ?? "", q.cursor ?? "", q.limit])}`;
  return cached(key, SHORT, () => searchJobs(q));
}

export type MapFeatureCollection = {
  type: "FeatureCollection";
  features: Array<{
    type: "Feature";
    geometry: { type: "Point"; coordinates: [number, number] };
    properties: { slug: string; name: string; status: string; openJobs: number; valuation: string };
  }>;
};

export function toGeoJson(list: CompanySummary[]): MapFeatureCollection {
  return {
    type: "FeatureCollection",
    features: list.map((c) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [c.lng, c.lat] },
      properties: { slug: c.slug, name: c.name, status: c.status, openJobs: c.openJobs, valuation: c.valuation.label },
    })),
  };
}

export const getMapData = () => cached("map:geojson", LONG, async () => toGeoJson(await listCompanies()));

export type Suggestion = { type: "company"; label: string; slug: string } | { type: "title"; label: string; count: number };

let trieState: { trie: Trie<Suggestion>; builtAt: number } | null = null;
let building: Promise<Trie<Suggestion>> | null = null;
const TRIE_TTL_MS = 10 * 60 * 1000;

/** In-process trie rebuilt every 10 min from a Redis-cached source (instances stay stateless). */
async function getTrie(): Promise<Trie<Suggestion>> {
  if (trieState && Date.now() - trieState.builtAt < TRIE_TTL_MS) return trieState.trie;
  building ??= (async () => {
    try {
      const src = await cached("autocomplete:source", LONG, autocompleteSource);
      const trie = new Trie<Suggestion>(8);
      // Companies outrank titles for the same prefix.
      for (const c of src.companies) {
        trie.insert({ label: c.name, weight: 1_000_000 + c.openJobs, value: { type: "company", label: c.name, slug: c.slug } });
      }
      for (const t of src.titles) trie.insert({ label: t.title, weight: t.n, value: { type: "title", label: t.title, count: t.n } });
      trieState = { trie, builtAt: Date.now() };
      return trie;
    } finally {
      building = null;
    }
  })();
  try {
    return await building;
  } catch (err) {
    if (trieState) return trieState.trie; // serve stale trie on failure
    throw err;
  }
}

export async function autocomplete(prefix: string, limit = 8): Promise<Suggestion[]> {
  return (await getTrie()).search(prefix, limit).map((e) => e.value);
}

export function resetAutocomplete(): void {
  trieState = null;
}
