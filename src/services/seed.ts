import { z } from "zod";
import type { Db } from "@/db/client";
import { CompanyInput } from "@/domain/company";
import { upsertCompany } from "@/repositories/companies";

/** Validates every record first; nothing is written if any record is invalid. */
export function parseSeed(raw: unknown): CompanyInput[] {
  const list = z.array(CompanyInput).parse(raw);
  const slugs = new Set<string>();
  for (const c of list) {
    if (slugs.has(c.slug)) throw new Error(`duplicate slug: ${c.slug}`);
    slugs.add(c.slug);
  }
  return list;
}

/** Insert-only by default so admin edits in the database survive re-seeding; overwrite=true resets to the file. */
export async function seedCompanies(db: Db, raw: unknown, opts: { overwrite?: boolean } = {}): Promise<number> {
  const list = parseSeed(raw);
  for (const c of list) await upsertCompany(db, c, { overwrite: opts.overwrite ?? false });
  return list.length;
}
