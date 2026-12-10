import { sql } from "drizzle-orm";
import {
  bigint, boolean, check, date, geometry, index, integer, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid,
} from "drizzle-orm/pg-core";

export const companyStatus = pgEnum("company_status", ["private", "public", "acquired"]);
export const atsProvider = pgEnum("ats_provider", ["greenhouse", "lever", "ashby"]);
export const valuationKind = pgEnum("valuation_kind", ["primary_round", "tender_offer", "secondary", "acquisition"]);
export const jobStatus = pgEnum("job_status", ["open", "closed"]);

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
};

export const companies = pgTable(
  "companies",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    website: text("website").notNull(),
    status: companyStatus("status").notNull(),
    foundedYear: integer("founded_year"),
    address: text("address").notNull(),
    addressSourceUrl: text("address_source_url").notNull(),
    location: geometry("location", { type: "point", mode: "xy", srid: 4326 }).notNull(),
    geocodeSource: text("geocode_source").notNull(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("companies_slug_uq").on(t.slug),
    index("companies_location_gist").using("gist", t.location),
    index("companies_name_trgm").using("gin", t.name.op("gin_trgm_ops")),
    check("companies_slug_fmt", sql`${t.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`),
    check("companies_founded_year_range", sql`${t.foundedYear} IS NULL OR ${t.foundedYear} BETWEEN 1900 AND 2100`),
    check("companies_website_https", sql`${t.website} LIKE 'https://%'`),
    check("companies_address_src_https", sql`${t.addressSourceUrl} LIKE 'https://%'`),
  ],
);

export const companyAtsBoards = pgTable(
  "company_ats_boards",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
    provider: atsProvider("provider").notNull(),
    boardSlug: text("board_slug").notNull(),
    active: boolean("active").notNull().default(true),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    lastSuccessAt: timestamp("last_success_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("ats_provider_slug_uq").on(t.provider, t.boardSlug),
    index("ats_company_idx").on(t.companyId),
  ],
);

/** Provenance is mandatory: a valuation without source_url + as_of cannot exist, so the UI shows "Undisclosed". */
export const valuations = pgTable(
  "valuations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
    amountUsd: bigint("amount_usd", { mode: "number" }).notNull(),
    asOf: date("as_of", { mode: "string" }).notNull(),
    kind: valuationKind("kind").notNull(),
    round: text("round"),
    sourceUrl: text("source_url").notNull(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("valuations_company_asof_kind_uq").on(t.companyId, t.asOf, t.kind),
    index("valuations_company_asof_idx").on(t.companyId, t.asOf.desc()),
    check("valuations_amount_pos", sql`${t.amountUsd} > 0`),
    check("valuations_source_https", sql`${t.sourceUrl} LIKE 'https://%'`),
  ],
);

export const jobs = pgTable(
  "jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
    boardId: uuid("board_id").notNull().references(() => companyAtsBoards.id, { onDelete: "cascade" }),
    externalId: text("external_id").notNull(),
    title: text("title").notNull(),
    department: text("department"),
    locationText: text("location_text"),
    remote: boolean("remote").notNull().default(false),
    url: text("url").notNull(),
    contentHash: text("content_hash").notNull(),
    status: jobStatus("status").notNull().default("open"),
    postedAt: timestamp("posted_at", { withTimezone: true }),
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("jobs_board_external_uq").on(t.boardId, t.externalId),
    index("jobs_status_company_idx").on(t.status, t.companyId),
    index("jobs_status_id_idx").on(t.status, t.id),
    index("jobs_title_trgm").using("gin", t.title.op("gin_trgm_ops")),
    check("jobs_closed_consistency", sql`(${t.status} = 'closed') = (${t.closedAt} IS NOT NULL)`),
  ],
);

export const syncRuns = pgTable(
  "sync_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    boardId: uuid("board_id").notNull().references(() => companyAtsBoards.id, { onDelete: "cascade" }),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    ok: boolean("ok"),
    fetched: integer("fetched"),
    upserted: integer("upserted"),
    closed: integer("closed"),
    error: text("error"),
  },
  (t) => [index("sync_runs_board_started_idx").on(t.boardId, t.startedAt.desc())],
);
