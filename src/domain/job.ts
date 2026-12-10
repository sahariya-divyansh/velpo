import { createHash } from "node:crypto";

/** Provider-independent job shape produced by every ATS adapter. */
export type NormalizedJob = {
  externalId: string;
  title: string;
  department: string | null;
  locationText: string | null;
  remote: boolean;
  url: string;
  postedAt: Date | null;
};

/** Stable hash of the fields we display; unchanged hash => skip the write. */
export function contentHash(j: NormalizedJob): string {
  const canonical = JSON.stringify([
    j.externalId,
    j.title.trim(),
    j.department?.trim() ?? null,
    j.locationText?.trim() ?? null,
    j.remote,
    j.url,
    j.postedAt?.toISOString() ?? null,
  ]);
  return createHash("sha256").update(canonical).digest("hex");
}

export function looksRemote(...texts: Array<string | null | undefined>): boolean {
  return texts.some((t) => !!t && /\bremote\b/i.test(t));
}

export function parseDate(v: string | number | null | undefined): Date | null {
  if (v === null || v === undefined || v === "") return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}
