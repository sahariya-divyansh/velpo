import { z } from "zod";

export const COMPANY_STATUSES = ["private", "public", "acquired"] as const;
export const ATS_PROVIDERS = ["greenhouse", "lever", "ashby"] as const;
export const VALUATION_KINDS = ["primary_round", "tender_offer", "secondary", "acquisition"] as const;

const httpsUrl = z.string().url().refine((u) => u.startsWith("https://"), "must be https");
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "must be YYYY-MM-DD");

export const ValuationInput = z.object({
  amountUsd: z.number().int().positive(),
  asOf: isoDate,
  kind: z.enum(VALUATION_KINDS),
  round: z.string().min(1).nullable(),
  sourceUrl: httpsUrl,
});

/** San Francisco bounding box; rejects geocodes that landed outside the city. */
export const SF_BOUNDS = { minLat: 37.70, maxLat: 37.84, minLng: -122.52, maxLng: -122.35 } as const;

export const CompanyInput = z.object({
  slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
  name: z.string().min(1).max(120),
  website: httpsUrl,
  status: z.enum(COMPANY_STATUSES),
  foundedYear: z.number().int().min(1900).max(2100).nullable(),
  address: z.string().min(5),
  addressSourceUrl: httpsUrl,
  lat: z.number().min(SF_BOUNDS.minLat).max(SF_BOUNDS.maxLat),
  lng: z.number().min(SF_BOUNDS.minLng).max(SF_BOUNDS.maxLng),
  geocodeSource: z.string().min(1),
  ats: z.object({ provider: z.enum(ATS_PROVIDERS), slug: z.string().min(1) }).nullable(),
  valuations: z.array(ValuationInput),
});

export type CompanyInput = z.infer<typeof CompanyInput>;
export type ValuationInput = z.infer<typeof ValuationInput>;

export type ValuationDisplay =
  | { kind: "disclosed"; amountUsd: number; asOf: string; sourceUrl: string; label: string }
  | { kind: "undisclosed"; label: "Undisclosed" };

/**
 * Picks the most recent sourced valuation. Anything lacking a source URL or an
 * as-of date is never shown as a figure: the result is "Undisclosed".
 */
export function latestValuation(
  vals: ReadonlyArray<{ amountUsd: number; asOf: string | null; sourceUrl: string | null }>,
): ValuationDisplay {
  let latest: { amountUsd: number; asOf: string; sourceUrl: string } | undefined;
  for (const v of vals) {
    if (!v.asOf || !v.sourceUrl || !(v.amountUsd > 0)) continue;
    if (!latest || v.asOf > latest.asOf) latest = { amountUsd: v.amountUsd, asOf: v.asOf, sourceUrl: v.sourceUrl };
  }
  if (!latest) return { kind: "undisclosed", label: "Undisclosed" };
  return { kind: "disclosed", ...latest, label: formatUsd(latest.amountUsd) };
}

export function formatUsd(n: number): string {
  if (n >= 1e12) return `$${trim(n / 1e12)}T`;
  if (n >= 1e9) return `$${trim(n / 1e9)}B`;
  if (n >= 1e6) return `$${trim(n / 1e6)}M`;
  return `$${n.toLocaleString("en-US")}`;
}

function trim(x: number): string {
  return Number(x.toFixed(2)).toString();
}
