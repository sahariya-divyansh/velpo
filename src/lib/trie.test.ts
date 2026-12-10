import { describe, expect, it } from "vitest";
import { decodeCursor, encodeCursor } from "@/domain/cursor";
import { Trie } from "./trie";

describe("Trie", () => {
  const t = new Trie<string>(3);
  t.insert({ label: "Software Engineer", weight: 50, value: "swe" });
  t.insert({ label: "Senior Software Engineer, Infra", weight: 30, value: "sswe" });
  t.insert({ label: "Sales Engineer", weight: 10, value: "se" });
  t.insert({ label: "Anthropic", weight: 1_000_000, value: "anthropic" });
  t.insert({ label: "Engineering Manager", weight: 20, value: "em" });

  it("matches prefixes at word starts, ranked by weight", () => {
    expect(t.search("eng").map((e) => e.value)).toEqual(["swe", "sswe", "em"]);
  });

  it("is case and accent insensitive", () => {
    expect(t.search("ANTH")[0]?.value).toBe("anthropic");
    expect(t.search("Énginéer").length).toBeGreaterThan(0);
  });

  it("returns nothing for unknown or empty prefix", () => {
    expect(t.search("zzz")).toEqual([]);
    expect(t.search("  ")).toEqual([]);
  });

  it("does not duplicate an entry reachable from several word starts", () => {
    const t2 = new Trie<string>(5);
    t2.insert({ label: "engineer engineer", weight: 1, value: "x" });
    expect(t2.search("eng")).toHaveLength(1);
  });
});

describe("cursor", () => {
  it("round-trips Postgres timestamp text with microseconds", () => {
    const c = { t: "2026-12-10 09:42:59.806147+00", id: "6f1c1b5e-2c4a-4c4e-9a43-0d2b8f1e7a11" };
    expect(decodeCursor(encodeCursor(c))).toEqual(c);
  });

  it("rejects tampered cursors", () => {
    expect(decodeCursor("not-base64-json")).toBeNull();
    expect(decodeCursor(Buffer.from(JSON.stringify({ t: "x'; drop table jobs", id: "1" })).toString("base64url"))).toBeNull();
  });
});
