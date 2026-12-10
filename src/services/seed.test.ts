import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseSeed } from "./seed";

const raw: unknown = JSON.parse(readFileSync("data/companies.json", "utf8"));

describe("seed data", () => {
  const list = parseSeed(raw);

  it("has 20 validated companies", () => {
    expect(list).toHaveLength(20);
  });

  it("every valuation has https source and as_of; every address has a source", () => {
    for (const c of list) {
      expect(c.addressSourceUrl).toMatch(/^https:\/\//);
      for (const v of c.valuations) {
        expect(v.sourceUrl).toMatch(/^https:\/\//);
        expect(v.asOf).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      }
    }
  });

  it("rejects a valuation without source_url", () => {
    const bad = structuredClone(raw) as Array<{ valuations: Array<Record<string, unknown>> }>;
    const withVal = bad.find((c) => c.valuations.length > 0)!;
    delete withVal.valuations[0]!.sourceUrl;
    expect(() => parseSeed(bad)).toThrow();
  });

  it("rejects coordinates outside San Francisco", () => {
    const bad = structuredClone(raw) as Array<Record<string, unknown>>;
    bad[0]!.lat = 40.7;
    expect(() => parseSeed(bad)).toThrow();
  });

  it("rejects duplicate slugs", () => {
    const arr = raw as unknown[];
    expect(() => parseSeed([...arr, arr[0]])).toThrow(/duplicate slug/);
  });
});
