import type { NormalizedJob } from "@/domain/job";
import { fetchJson } from "@/lib/http";

export type AtsProvider = "greenhouse" | "lever" | "ashby";

export type FetchFn = (url: string) => Promise<unknown>;

/**
 * Every ATS sits behind this interface. `fetchJobs` must either return the
 * board's complete current job list or throw: a partial list would wrongly
 * close jobs.
 */
export interface AtsAdapter {
  readonly provider: AtsProvider;
  boardUrl(slug: string): string;
  /** Pure: validate and normalize a raw API payload. Throws on unexpected shape. */
  parse(raw: unknown, slug: string): NormalizedJob[];
  fetchJobs(slug: string, fetchFn?: FetchFn): Promise<NormalizedJob[]>;
}

export function defineAdapter(def: Omit<AtsAdapter, "fetchJobs">): AtsAdapter {
  return {
    ...def,
    async fetchJobs(slug, fetchFn = (u) => fetchJson(u)) {
      const raw = await fetchFn(def.boardUrl(slug));
      return dedupe(def.parse(raw, slug));
    },
  };
}

function dedupe(jobs: NormalizedJob[]): NormalizedJob[] {
  const seen = new Map<string, NormalizedJob>();
  for (const j of jobs) if (!seen.has(j.externalId)) seen.set(j.externalId, j);
  return [...seen.values()];
}
