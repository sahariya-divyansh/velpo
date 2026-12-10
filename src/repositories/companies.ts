import { sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { companies, companyAtsBoards, valuations } from "@/db/schema";
import type { CompanyInput } from "@/domain/company";

/** Idempotent upsert of a company and its child rows, keyed on natural keys. */
export async function upsertCompany(db: Db, input: CompanyInput): Promise<string> {
  return db.transaction(async (tx) => {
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
    const [row] = await tx
      .insert(companies)
      .values(values)
      .onConflictDoUpdate({ target: companies.slug, set: { ...values, updatedAt: sql`now()` } })
      .returning({ id: companies.id });
    if (!row) throw new Error(`upsert failed for ${input.slug}`);

    if (input.ats) {
      await tx
        .insert(companyAtsBoards)
        .values({ companyId: row.id, provider: input.ats.provider, boardSlug: input.ats.slug })
        .onConflictDoUpdate({
          target: [companyAtsBoards.provider, companyAtsBoards.boardSlug],
          set: { companyId: row.id, active: true, updatedAt: sql`now()` },
        });
    }

    for (const v of input.valuations) {
      const vals = { companyId: row.id, amountUsd: v.amountUsd, asOf: v.asOf, kind: v.kind, round: v.round, sourceUrl: v.sourceUrl };
      await tx
        .insert(valuations)
        .values(vals)
        .onConflictDoUpdate({
          target: [valuations.companyId, valuations.asOf, valuations.kind],
          set: { amountUsd: vals.amountUsd, round: vals.round, sourceUrl: vals.sourceUrl, updatedAt: sql`now()` },
        });
    }
    return row.id;
  });
}
