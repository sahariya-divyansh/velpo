import { sqlClient } from "@/db/client";
import { decodeCursor, encodeCursor } from "@/domain/cursor";
import { latestValuation, type ValuationDisplay } from "@/domain/company";

export type CompanySummary = {
  slug: string;
  name: string;
  website: string;
  status: "private" | "public" | "acquired";
  foundedYear: number | null;
  address: string;
  lat: number;
  lng: number;
  openJobs: number;
  /** False when we have no public job board for this company (job count unknown, not zero). */
  jobsTracked: boolean;
  valuation: ValuationDisplay;
};

export type CompanyDetail = CompanySummary & {
  addressSourceUrl: string;
  valuations: Array<{ amountUsd: number; asOf: string; kind: string; round: string | null; sourceUrl: string }>;
  departments: Array<{ name: string; openJobs: number }>;
  ats: Array<{ provider: string; lastSuccessAt: string | null }>;
};

export type JobItem = {
  id: string;
  title: string;
  department: string | null;
  locationText: string | null;
  remote: boolean;
  url: string;
  postedAt: string | null;
  company: { slug: string; name: string };
};

type Bbox = [minLng: number, minLat: number, maxLng: number, maxLat: number];

const iso = (v: unknown): string | null => (v == null ? null : new Date(v as string).toISOString());
const day = (v: unknown): string => String(v).slice(0, 10);

type CompanyRow = {
  slug: string; name: string; website: string; status: CompanySummary["status"]; founded_year: number | null;
  address: string; lat: number; lng: number; open_jobs: number; tracked: boolean;
  v_amount: number | null; v_as_of: string | null; v_source: string | null;
};

function toSummary(r: CompanyRow): CompanySummary {
  return {
    slug: r.slug,
    name: r.name,
    website: r.website,
    status: r.status,
    foundedYear: r.founded_year,
    address: r.address,
    lat: r.lat,
    lng: r.lng,
    openJobs: r.open_jobs,
    jobsTracked: r.tracked,
    valuation:
      r.status === "public" || r.v_amount == null
        ? latestValuation([])
        : latestValuation([{ amountUsd: r.v_amount, asOf: r.v_as_of && day(r.v_as_of), sourceUrl: r.v_source }]),
  };
}

export async function listCompanies(bbox?: Bbox): Promise<CompanySummary[]> {
  const sql = sqlClient();
  const where = bbox
    ? sql`where c.location && ST_MakeEnvelope(${bbox[0]}, ${bbox[1]}, ${bbox[2]}, ${bbox[3]}, 4326)`
    : sql``;
  const rows = await sql<CompanyRow[]>`
    select c.slug, c.name, c.website, c.status, c.founded_year, c.address,
           ST_Y(c.location) as lat, ST_X(c.location) as lng,
           coalesce(j.n, 0)::int as open_jobs,
           exists(select 1 from company_ats_boards b where b.company_id = c.id and b.active) as tracked,
           v.amount_usd::float8 as v_amount, v.as_of::text as v_as_of, v.source_url as v_source
    from companies c
    left join lateral (
      select amount_usd, as_of, source_url from valuations where company_id = c.id order by as_of desc limit 1
    ) v on true
    left join lateral (
      select count(*) as n from jobs where company_id = c.id and status = 'open'
    ) j on true
    ${where}
    order by c.name`;
  return rows.map(toSummary);
}

export async function getCompany(slug: string): Promise<CompanyDetail | null> {
  const sql = sqlClient();
  const [row] = await sql<Array<CompanyRow & { id: string; address_source_url: string }>>`
    select c.id, c.slug, c.name, c.website, c.status, c.founded_year, c.address, c.address_source_url,
           ST_Y(c.location) as lat, ST_X(c.location) as lng,
           (select count(*) from jobs where company_id = c.id and status = 'open')::int as open_jobs,
           exists(select 1 from company_ats_boards b where b.company_id = c.id and b.active) as tracked,
           null::float8 as v_amount, null::text as v_as_of, null::text as v_source
    from companies c where c.slug = ${slug}`;
  if (!row) return null;

  const [vals, depts, ats] = await Promise.all([
    sql<Array<{ amount_usd: number; as_of: string; kind: string; round: string | null; source_url: string }>>`
      select amount_usd::float8 as amount_usd, as_of::text as as_of, kind, round, source_url
      from valuations where company_id = ${row.id} order by as_of desc`,
    sql<Array<{ name: string; n: number }>>`
      select coalesce(department, 'Other') as name, count(*)::int as n
      from jobs where company_id = ${row.id} and status = 'open'
      group by 1 order by n desc, name limit 12`,
    sql<Array<{ provider: string; last_success_at: string | null }>>`
      select provider, last_success_at from company_ats_boards where company_id = ${row.id} and active`,
  ]);

  const valuations = vals.map((v) => ({
    amountUsd: v.amount_usd, asOf: day(v.as_of), kind: v.kind, round: v.round, sourceUrl: v.source_url,
  }));
  return {
    ...toSummary(row),
    valuation: row.status === "public" ? latestValuation([]) : latestValuation(valuations),
    addressSourceUrl: row.address_source_url,
    valuations,
    departments: depts.map((d) => ({ name: d.name, openJobs: d.n })),
    ats: ats.map((a) => ({ provider: a.provider, lastSuccessAt: iso(a.last_success_at) })),
  };
}

export type JobQuery = {
  company?: string;
  q?: string;
  remote?: boolean;
  department?: string;
  cursor?: string;
  limit: number;
};

export class InvalidCursorError extends Error {}

/** Open jobs, newest first, keyset-paginated (no OFFSET). */
export async function searchJobs(query: JobQuery): Promise<{ items: JobItem[]; nextCursor: string | null }> {
  const sql = sqlClient();
  const cur = query.cursor ? decodeCursor(query.cursor) : null;
  if (query.cursor && !cur) throw new InvalidCursorError("invalid cursor");

  const conds = [sql`j.status = 'open'`];
  if (query.company) conds.push(sql`c.slug = ${query.company}`);
  if (query.remote !== undefined) conds.push(sql`j.remote = ${query.remote}`);
  if (query.department) conds.push(sql`j.department = ${query.department}`);
  if (query.q) conds.push(sql`j.title ilike ${"%" + escapeLike(query.q) + "%"}`);
  if (cur) conds.push(sql`(coalesce(j.posted_at, j.first_seen_at), j.id) < (${cur.t}::timestamptz, ${cur.id}::uuid)`);
  const where = conds.reduce((acc, c) => sql`${acc} and ${c}`);

  const rows = await sql<Array<{
    id: string; title: string; department: string | null; location_text: string | null; remote: boolean; url: string;
    posted_at: string | null; sort_ts: string; slug: string; name: string;
  }>>`
    select j.id, j.title, j.department, j.location_text, j.remote, j.url, j.posted_at,
           coalesce(j.posted_at, j.first_seen_at)::text as sort_ts, c.slug, c.name
    from jobs j join companies c on c.id = j.company_id
    where ${where}
    order by coalesce(j.posted_at, j.first_seen_at) desc, j.id desc
    limit ${query.limit + 1}`;

  const page = rows.slice(0, query.limit);
  const last = page[page.length - 1];
  return {
    items: page.map((r) => ({
      id: r.id, title: r.title, department: r.department, locationText: r.location_text, remote: r.remote, url: r.url,
      postedAt: iso(r.posted_at), company: { slug: r.slug, name: r.name },
    })),
    nextCursor: rows.length > query.limit && last ? encodeCursor({ t: last.sort_ts, id: last.id }) : null,
  };
}

function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (m) => "\\" + m);
}

/** Inputs for the autocomplete trie: company names and distinct open job titles with counts. */
export async function autocompleteSource(): Promise<{
  companies: Array<{ slug: string; name: string; openJobs: number }>;
  titles: Array<{ title: string; n: number }>;
}> {
  const sql = sqlClient();
  const [companies, titles] = await Promise.all([
    sql<Array<{ slug: string; name: string; open_jobs: number }>>`
      select c.slug, c.name, (select count(*) from jobs j where j.company_id = c.id and j.status = 'open')::int as open_jobs
      from companies c`,
    sql<Array<{ title: string; n: number }>>`
      select title, count(*)::int as n from jobs where status = 'open' group by title order by n desc limit 5000`,
  ]);
  return { companies: companies.map((c) => ({ slug: c.slug, name: c.name, openJobs: c.open_jobs })), titles };
}

/** Changes whenever data changes; used as ETag / cache-busting version. */
export async function dataVersion(): Promise<string> {
  const sql = sqlClient();
  const [r] = await sql<Array<{ v: string | null }>>`
    select greatest(
      (select max(updated_at) from companies),
      (select max(updated_at) from valuations),
      (select max(updated_at) from jobs)
    )::text as v`;
  return Buffer.from(r?.v ?? "0").toString("base64url");
}

export async function lastSuccessfulSync(): Promise<string | null> {
  const [r] = await sqlClient()<Array<{ t: string | null }>>`
    select max(last_success_at)::text as t from company_ats_boards where active`;
  return r?.t ? new Date(r.t).toISOString() : null;
}

export async function pingDb(): Promise<void> {
  await sqlClient()`select 1`;
}
