import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db, sqlClient } from "@/db/client";
import type { NormalizedJob } from "@/domain/job";
import type { AtsAdapter, AtsProvider } from "@/ingestion/adapter";
import { createLogger } from "@/lib/logger";
import type { BoardRow } from "@/repositories/jobs";
import { seedCompanies } from "@/services/seed";
import { EMPTY_GUARD_MIN_OPEN, syncBoard } from "@/services/sync";

process.env.DATABASE_URL ??= "postgres://velpo:velpo@localhost:5432/velpo";

const job = (id: string, title = `Job ${id}`): NormalizedJob => ({
  externalId: id, title, department: "Eng", locationText: "San Francisco", remote: false, url: `https://x.test/${id}`, postedAt: null,
});

let next: () => Promise<NormalizedJob[]>;
const fake: AtsAdapter = {
  provider: "greenhouse",
  boardUrl: () => "https://x.test",
  parse: () => [],
  fetchJobs: () => next(),
};
const adapters = { greenhouse: fake, ashby: fake, lever: fake } as Record<AtsProvider, AtsAdapter>;
const deps = () => ({ db: db(), adapters, logger: createLogger("test") });

describe("syncBoard", () => {
  let board: BoardRow;

  beforeAll(async () => {
    await seedCompanies(db(), JSON.parse(readFileSync("data/companies.json", "utf8")));
    // A throwaway board so tests never touch real synced jobs.
    const sql = sqlClient();
    await sql`delete from company_ats_boards where board_slug = 'velpo-test-board'`;
    const [b] = await sql`
      insert into company_ats_boards (company_id, provider, board_slug, active)
      select id, 'lever', 'velpo-test-board', false from companies where slug = 'discord'
      returning id, company_id`;
    board = { id: b!.id, companyId: b!.company_id, provider: "lever", boardSlug: "velpo-test-board", lastSuccessAt: null };
  });
  beforeEach(async () => {
    await sqlClient()`delete from jobs where board_id = ${board.id}`;
  });
  afterAll(async () => {
    await sqlClient()`delete from company_ats_boards where id = ${board.id}`;
    await sqlClient().end();
  });

  const openIds = async () =>
    (await sqlClient()`select external_id from jobs where board_id = ${board.id} and status = 'open' order by external_id`).map(
      (r) => r.external_id as string,
    );

  it("inserts, is idempotent, and detects changes by hash", async () => {
    next = async () => [job("1"), job("2")];
    const a = await syncBoard(deps(), board);
    expect(a).toMatchObject({ ok: true, inserted: 2, updated: 0 });

    const b = await syncBoard(deps(), board);
    expect(b).toMatchObject({ ok: true, inserted: 0, updated: 0, unchanged: 2, closed: 0 });

    next = async () => [job("1", "Renamed"), job("2")];
    const c = await syncBoard(deps(), board);
    expect(c).toMatchObject({ ok: true, inserted: 0, updated: 1, unchanged: 1 });
  });

  it("closes missing jobs only after a successful fetch, and reopens on return", async () => {
    next = async () => [job("1"), job("2"), job("3")];
    await syncBoard(deps(), board);

    next = async () => { throw new Error("upstream 503"); };
    const failed = await syncBoard(deps(), board);
    expect(failed.ok).toBe(false);
    expect(await openIds()).toEqual(["1", "2", "3"]);

    next = async () => [job("1")];
    const ok = await syncBoard(deps(), board);
    expect(ok).toMatchObject({ ok: true, closed: 2 });
    expect(await openIds()).toEqual(["1"]);
    const [closed] = await sqlClient()`select closed_at from jobs where board_id = ${board.id} and external_id = '2'`;
    expect(closed?.closed_at).toBeTruthy();

    next = async () => [job("1"), job("2")];
    await syncBoard(deps(), board);
    expect(await openIds()).toEqual(["1", "2"]);
  });

  it("does not wipe a board on a suspicious empty response", async () => {
    next = async () => Array.from({ length: EMPTY_GUARD_MIN_OPEN }, (_, i) => job(String(i)));
    await syncBoard(deps(), board);
    next = async () => [];
    const r = await syncBoard(deps(), board);
    expect(r).toMatchObject({ ok: true, closed: 0, skippedClose: true });
    expect((await openIds()).length).toBe(EMPTY_GUARD_MIN_OPEN);
  });

  it("records sync runs and last success", async () => {
    next = async () => [job("9")];
    await syncBoard(deps(), board);
    const [run] = await sqlClient()`select ok, fetched from sync_runs where board_id = ${board.id} order by started_at desc limit 1`;
    expect(run).toMatchObject({ ok: true, fetched: 1 });
    const [b] = await sqlClient()`select last_success_at from company_ats_boards where id = ${board.id}`;
    expect(b?.last_success_at).toBeTruthy();
  });
});
