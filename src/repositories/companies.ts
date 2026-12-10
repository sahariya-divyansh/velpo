import { eq, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { companies, companyAtsBoards, valuations } from "@/db/schema";
import type { CompanyInput } from "@/domain/company";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/**
 * Idempotent write of a company and its child rows, keyed on natural keys.
 * overwrite=false (seed default): existing rows are left untouched, so admin
 * edits made in the app are never reverted by re-seeding.
 */
export async function upsertCompany(db: Db | Tx, input: CompanyInput, opts: { overwrite?: boolean } = {}): Promise<string> {
  const overwrite = opts.overwrite ?? true;
  const run = async (tx: Tx | Db) => {
    const values = {
      slug: input.slug,
      name: input.name,
      website: input.website,
      status: input.status,
      foundedYear: input.foundedYear,
      address: input.address,
      addressSourceUrl: input.addressSourceUrl,
      location: { x: input.lng, y: input.lat },
      geocodeSource: input.geocodeSource,
    };
    const insert = tx.insert(companies).values(values);
    const [row] = overwrite
      ? await insert.onConflictDoUpdate({ target: companies.slug, set: { ...values, updatedAt: sql`now()` } }).returning({ id: companies.id })
      : await insert.onConflictDoNothing({ target: companies.slug }).returning({ id: companies.id });
    const id = row?.id ?? (await tx.select({ id: companies.id }).from(companies).where(eq(companies.slug, input.slug)))[0]?.id;
    if (!id) throw new Error(`upsert failed for ${input.slug}`);
    if (!row && !overwrite) return id; // existed already: leave children alone too

    if (input.ats) {
      await tx
        .insert(companyAtsBoards)
        .values({ companyId: id, provider: input.ats.provider, boardSlug: input.ats.slug })
        .onConflictDoUpdate({
          target: [companyAtsBoards.provider, companyAtsBoards.boardSlug],
          set: { companyId: id, active: true, updatedAt: sql`now()` },
        });
    }

    for (const v of input.valuations) {
      const vals = { companyId: id, amountUsd: v.amountUsd, asOf: v.asOf, kind: v.kind, round: v.round, sourceUrl: v.sourceUrl };
      await tx
        .insert(valuations)
        .values(vals)
        .onConflictDoUpdate({
          target: [valuations.companyId, valuations.asOf, valuations.kind],
          set: { amountUsd: vals.amountUsd, round: vals.round, sourceUrl: vals.sourceUrl, updatedAt: sql`now()` },
        });
    }
    return id;
  };
  // Inside an outer transaction this becomes a savepoint.
  return (db as Db).transaction(run);
}

/** All companies in the seed-file format (for exporting admin edits back into data/companies.json). */
export async function exportCompanies(db: Db): Promise<CompanyInput[]> {
  const rows = await db.execute<{
    slug: string; name: string; website: string; status: CompanyInput["status"]; founded_year: number | null; address: string;
    address_source_url: string; lat: number; lng: number; geocode_source: string; provider: "greenhouse" | "lever" | "ashby" | null;
    board_slug: string | null; vals: CompanyInput["valuations"] | null;
  }>(sql`
    select c.slug, c.name, c.website, c.status, c.founded_year, c.address, c.address_source_url,
           ST_Y(c.location) as lat, ST_X(c.location) as lng, c.geocode_source,
           b.provider, b.board_slug,
           (select json_agg(json_build_object('amountUsd', v.amount_usd::float8, 'asOf', v.as_of::text, 'kind', v.kind,
                    'round', v.round, 'sourceUrl', v.source_url) order by v.as_of)
            from valuations v where v.company_id = c.id) as vals
    from companies c
    left join lateral (select provider, board_slug from company_ats_boards where company_id = c.id and active limit 1) b on true
    order by c.slug`);
  return rows.map((r) => ({
    slug: r.slug,
    name: r.name,
    website: r.website,
    status: r.status,
    foundedYear: r.founded_year,
    address: r.address,
    addressSourceUrl: r.address_source_url,
    lat: Number(r.lat),
    lng: Number(r.lng),
    geocodeSource: r.geocode_source,
    ats: r.provider && r.board_slug ? { provider: r.provider, slug: r.board_slug } : null,
    valuations: r.vals ?? [],
  }));
}
