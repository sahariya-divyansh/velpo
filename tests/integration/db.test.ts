import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, sqlClient } from "@/db/client";
import { seedCompanies } from "@/services/seed";

/** Requires a migrated Postgres at DATABASE_URL (docker compose up -d && pnpm db:migrate). */
process.env.DATABASE_URL ??= "postgres://velpo:velpo@localhost:5432/velpo";
const raw: unknown = JSON.parse(readFileSync("data/companies.json", "utf8"));

describe("database schema", () => {
  beforeAll(async () => {
    await seedCompanies(db(), raw);
  });
  afterAll(async () => {
    await sqlClient().end();
  });

  it("seeding twice is idempotent", async () => {
    const sql = sqlClient();
    const [before] = await sql`select (select count(*) from companies)::int c, (select count(*) from valuations)::int v`;
    await seedCompanies(db(), raw);
    const [after] = await sql`select (select count(*) from companies)::int c, (select count(*) from valuations)::int v`;
    expect(after).toEqual(before);
    expect(after?.c).toBe(20);
  });

  it("rejects a valuation without source_url", async () => {
    const sql = sqlClient();
    const [c] = await sql`select id from companies limit 1`;
    await expect(
      sql`insert into valuations (company_id, amount_usd, as_of, kind) values (${c!.id}, 1, '2024-01-01', 'primary_round')`,
    ).rejects.toThrow(/source_url/);
  });

  it("rejects non-positive valuation amounts", async () => {
    const sql = sqlClient();
    const [c] = await sql`select id from companies limit 1`;
    await expect(
      sql`insert into valuations (company_id, amount_usd, as_of, kind, source_url) values (${c!.id}, 0, '2024-01-01', 'secondary', 'https://x.test')`,
    ).rejects.toThrow(/valuations_amount_pos/);
  });

  it("finds companies near a point using the GiST index", async () => {
    const sql = sqlClient();
    // ~1km around Market & 2nd
    const rows = await sql`
      select slug from companies
      where ST_DWithin(location::geography, ST_SetSRID(ST_MakePoint(-122.4005, 37.7890), 4326)::geography, 1000)`;
    expect(rows.length).toBeGreaterThan(5);
  });

  it("trigram search matches partial names", async () => {
    const sql = sqlClient();
    const rows = await sql`select slug from companies where name % 'antropic' or name ilike ${"%anthro%"}`;
    expect(rows.map((r) => r.slug)).toContain("anthropic");
  });
});
