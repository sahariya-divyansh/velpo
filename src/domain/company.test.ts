import { describe, expect, it } from "vitest";
import { formatUsd, latestValuation } from "./company";

describe("latestValuation", () => {
  it("is Undisclosed with no rows", () => {
    expect(latestValuation([])).toEqual({ kind: "undisclosed", label: "Undisclosed" });
  });

  it("ignores rows missing source_url or as_of", () => {
    const r = latestValuation([
      { amountUsd: 5e9, asOf: null, sourceUrl: "https://x.test" },
      { amountUsd: 6e9, asOf: "2025-01-01", sourceUrl: null },
    ]);
    expect(r.kind).toBe("undisclosed");
  });

  it("picks the most recent sourced row", () => {
    const r = latestValuation([
      { amountUsd: 1e9, asOf: "2021-01-01", sourceUrl: "https://a.test" },
      { amountUsd: 3e9, asOf: "2024-06-01", sourceUrl: "https://b.test" },
      { amountUsd: 2e9, asOf: "2023-01-01", sourceUrl: "https://c.test" },
    ]);
    expect(r).toMatchObject({ kind: "disclosed", amountUsd: 3e9, asOf: "2024-06-01", label: "$3B" });
  });
});

describe("formatUsd", () => {
  it.each([
    [965e9, "$965B"],
    [15.5e9, "$15.5B"],
    [1.25e12, "$1.25T"],
    [750e6, "$750M"],
  ])("%d -> %s", (n, s) => expect(formatUsd(n)).toBe(s));
});
