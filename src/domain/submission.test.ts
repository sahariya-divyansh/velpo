import { describe, expect, it } from "vitest";
import { SubmissionInput } from "./submission";

const newCo = {
  kind: "new_company",
  name: "Acme Robotics",
  website: "https://acme.example",
  sourceUrls: ["https://news.example/acme"],
};

describe("SubmissionInput", () => {
  it("accepts a minimal new-company submission", () => {
    expect(SubmissionInput.parse(newCo)).toMatchObject({ kind: "new_company", name: "Acme Robotics" });
  });

  it("requires https links and at least one source", () => {
    expect(() => SubmissionInput.parse({ ...newCo, website: "http://acme.example" })).toThrow();
    expect(() => SubmissionInput.parse({ ...newCo, sourceUrls: [] })).toThrow();
    expect(() => SubmissionInput.parse({ ...newCo, sourceUrls: ["javascript:alert(1)"] })).toThrow();
  });

  it("treats an empty email as absent but rejects a malformed one", () => {
    expect(SubmissionInput.parse({ ...newCo, contactEmail: "" }).contactEmail).toBeUndefined();
    expect(() => SubmissionInput.parse({ ...newCo, contactEmail: "nope" })).toThrow();
  });

  it("rejects a filled honeypot at validation time", () => {
    expect(() => SubmissionInput.parse({ ...newCo, website2: "http://spam" })).toThrow();
  });

  it("validates corrections", () => {
    const ok = { kind: "correction", companySlug: "notion", field: "address", message: "They moved to a new office last month." };
    expect(SubmissionInput.parse(ok)).toMatchObject({ field: "address" });
    expect(() => SubmissionInput.parse({ ...ok, message: "short" })).toThrow();
    expect(() => SubmissionInput.parse({ ...ok, field: "ceo" })).toThrow();
    expect(SubmissionInput.parse({ ...ok, sourceUrl: "" }).kind).toBe("correction");
  });
});
