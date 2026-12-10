import { describe, expect, it } from "vitest";
import { normalizeEmail, randomToken, safeNext, sha256 } from "./tokens";

describe("tokens", () => {
  it("generates unique 256-bit tokens and stable hashes", () => {
    const a = randomToken();
    expect(a).toHaveLength(43);
    expect(randomToken()).not.toBe(a);
    expect(sha256(a)).toBe(sha256(a));
    expect(sha256(a)).not.toBe(a);
  });

  it("normalizes emails", () => {
    expect(normalizeEmail("  Ada@Example.COM ")).toBe("ada@example.com");
  });

  it("only allows same-site relative redirects", () => {
    expect(safeNext("/companies/notion?x=1")).toBe("/companies/notion?x=1");
    for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)", "", null, undefined]) {
      expect(safeNext(bad)).toBe("/account");
    }
  });
});
