import { describe, expect, it } from "vitest";
import type { CompanySummary } from "@/repositories/read";
import { DEFAULT_FILTERS, filterCompanies, jobCount, valuationLine } from "./types";

const c = (slug: string, openJobs: number, status: CompanySummary["status"] = "private"): CompanySummary => ({
  slug, name: slug, website: "https://x.test", status, foundedYear: null, address: "", lat: 0, lng: 0, openJobs, jobsTracked: true,
  valuation: { kind: "undisclosed", label: "Undisclosed" },
});

describe("filterCompanies", () => {
  const list = [c("b", 0), c("a", 5), c("p", 3, "public"), c("z", 5)];

  it("sorts by open jobs, then name", () => {
    expect(filterCompanies(list, DEFAULT_FILTERS).map((x) => x.slug)).toEqual(["a", "z", "p", "b"]);
  });

  it("applies hiring and status filters", () => {
    expect(filterCompanies(list, { ...DEFAULT_FILTERS, hiring: true }).map((x) => x.slug)).toEqual(["a", "z", "p"]);
    expect(filterCompanies(list, { ...DEFAULT_FILTERS, status: "public" }).map((x) => x.slug)).toEqual(["p"]);
  });
});

describe("labels", () => {
  it("formats valuation lines honestly", () => {
    expect(valuationLine(c("x", 0))).toBe("Valuation undisclosed");
    expect(valuationLine(c("x", 0, "public"))).toBe("Public company");
    expect(
      valuationLine({ status: "private", valuation: { kind: "disclosed", amountUsd: 1, asOf: "2026-05-28", sourceUrl: "https://s", label: "$965B" } }),
    ).toBe("$965B valuation, May 2026");
  });

  it("pluralizes job counts", () => {
    expect([jobCount(0), jobCount(1), jobCount(1234), jobCount(0, false)]).toEqual(["No open jobs", "1 open job", "1,234 open jobs", "Jobs not tracked"]);
  });
});
