import type { CompanyDetail, CompanySummary, JobItem } from "@/repositories/read";
import type { Suggestion } from "@/services/catalog";

export type { CompanyDetail, CompanySummary, JobItem, Suggestion };

export type Filters = { hiring: boolean; remote: boolean; status: "any" | "private" | "public" | "acquired" };

export const DEFAULT_FILTERS: Filters = { hiring: false, remote: false, status: "any" };

export function filterCompanies(list: CompanySummary[], f: Filters): CompanySummary[] {
  return list
    .filter((c) => (f.hiring ? c.openJobs > 0 : true))
    .filter((c) => (f.status === "any" ? true : c.status === f.status))
    .sort((a, b) => b.openJobs - a.openJobs || a.name.localeCompare(b.name));
}

export function valuationLine(c: Pick<CompanySummary, "valuation" | "status">): string {
  if (c.status === "public") return "Public company";
  if (c.valuation.kind === "undisclosed") return "Valuation undisclosed";
  const d = new Date(c.valuation.asOf + "T00:00:00Z");
  const when = d.toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
  return `${c.valuation.label} valuation, ${when}`;
}

export function jobCount(n: number, tracked = true): string {
  if (!tracked) return "Jobs not tracked";
  return n === 0 ? "No open jobs" : n === 1 ? "1 open job" : `${n.toLocaleString("en-US")} open jobs`;
}

export const VALUATION_KIND_LABEL: Record<string, string> = {
  primary_round: "Funding round",
  tender_offer: "Tender offer",
  secondary: "Secondary sale",
  acquisition: "Acquisition",
};
