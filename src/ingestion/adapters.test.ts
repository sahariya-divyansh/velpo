import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { contentHash, type NormalizedJob } from "@/domain/job";
import { ashby } from "./ashby";
import { greenhouse } from "./greenhouse";
import { lever } from "./lever";

const fixture = (name: string): unknown => JSON.parse(readFileSync(`tests/fixtures/${name}`, "utf8"));

function expectValid(jobs: NormalizedJob[]) {
  expect(jobs.length).toBeGreaterThan(0);
  for (const j of jobs) {
    expect(j.externalId).toBeTruthy();
    expect(j.title).toBeTruthy();
    expect(j.url).toMatch(/^https:\/\//);
  }
}

describe("greenhouse adapter", () => {
  const jobs = greenhouse.parse(fixture("greenhouse-departments.json"), "discord");
  it("normalizes real payload", () => {
    expectValid(jobs);
    expect(jobs[0]!.department).toBeTruthy();
    expect(jobs[0]!.postedAt).toBeInstanceOf(Date);
  });
  it("uses the departments endpoint", () => {
    expect(greenhouse.boardUrl("discord")).toBe("https://boards-api.greenhouse.io/v1/boards/discord/departments");
  });
  it("dedupes a job listed under two departments, preferring the leaf", async () => {
    const job = { id: 1, title: "Eng", absolute_url: "https://x.test/1", location: { name: "SF" } };
    const raw = {
      departments: [
        { id: 10, name: "Engineering", child_ids: [11], jobs: [job] },
        { id: 11, name: "Platform", child_ids: [], jobs: [job] },
      ],
    };
    const out = await greenhouse.fetchJobs("x", async () => raw);
    expect(out).toHaveLength(1);
    expect(out[0]!.department).toBe("Platform");
  });
  it("throws on unexpected shape instead of returning a partial list", () => {
    expect(() => greenhouse.parse({ jobs: [] }, "x")).toThrow();
  });
});

describe("ashby adapter", () => {
  it("normalizes real payload and remote flag", () => {
    const jobs = ashby.parse(fixture("ashby-board.json"), "linear");
    expectValid(jobs);
    expect(jobs.every((j) => j.remote)).toBe(true);
  });
  it("skips unlisted jobs", () => {
    const raw = { jobs: [{ id: "a", title: "T", jobUrl: "https://x.test/a", isListed: false }] };
    expect(ashby.parse(raw, "x")).toHaveLength(0);
  });
});

describe("lever adapter", () => {
  it("normalizes real payload", () => {
    const jobs = lever.parse(fixture("lever-postings.json"), "rigetti");
    expectValid(jobs);
    expect(jobs[0]!.postedAt).toBeInstanceOf(Date);
    expect(jobs[0]!.department).toBeTruthy();
  });
  it("rejects a non-array payload", () => {
    expect(() => lever.parse({ ok: false }, "x")).toThrow();
  });
});

describe("contentHash", () => {
  const base: NormalizedJob = {
    externalId: "1", title: "Eng", department: null, locationText: "SF", remote: false, url: "https://x.test", postedAt: null,
  };
  it("is stable and ignores surrounding whitespace", () => {
    expect(contentHash(base)).toBe(contentHash({ ...base, title: " Eng " }));
  });
  it("changes when a displayed field changes", () => {
    expect(contentHash(base)).not.toBe(contentHash({ ...base, title: "Senior Eng" }));
  });
});
