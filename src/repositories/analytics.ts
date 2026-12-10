import { sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { analyticsEvents } from "@/db/schema";

export async function insertEvent(db: Db, e: typeof analyticsEvents.$inferInsert): Promise<void> {
  await db.insert(analyticsEvents).values(e);
}

export type AnalyticsSummary = {
  days: number;
  totals: Array<{ name: string; n: number }>;
  daily: Array<{ day: string; pageViews: number }>;
  topCompanies: Array<{ slug: string; n: number }>;
  topSearches: Array<{ term: string; n: number }>;
  topReferrers: Array<{ host: string; n: number }>;
};

export async function analyticsSummary(db: Db, days = 30): Promise<AnalyticsSummary> {
  const since = sql`current_date - ${days}::int`;
  const [totals, daily, topCompanies, topSearches, topReferrers] = await Promise.all([
    db.execute<{ name: string; n: number }>(sql`
      select name, count(*)::int as n from analytics_events where day > ${since} group by name order by n desc`),
    db.execute<{ day: string; n: number }>(sql`
      select day::text as day, count(*)::int as n from analytics_events
      where day > ${since} and name = 'page_view' group by day order by day`),
    db.execute<{ slug: string; n: number }>(sql`
      select slug, count(*)::int as n from analytics_events
      where day > ${since} and name = 'company_view' and slug is not null group by slug order by n desc limit 10`),
    db.execute<{ term: string; n: number }>(sql`
      select path as term, count(*)::int as n from analytics_events
      where day > ${since} and name = 'search' and path is not null group by path order by n desc limit 10`),
    db.execute<{ host: string; n: number }>(sql`
      select referrer_host as host, count(*)::int as n from analytics_events
      where day > ${since} and name = 'page_view' and referrer_host is not null group by referrer_host order by n desc limit 10`),
  ]);
  return {
    days,
    totals: [...totals],
    daily: daily.map((d) => ({ day: d.day, pageViews: d.n })),
    topCompanies: [...topCompanies],
    topSearches: [...topSearches],
    topReferrers: [...topReferrers],
  };
}

/** Keeps the table bounded; called by the sync worker. */
export async function pruneEvents(db: Db, keepDays = 400): Promise<void> {
  await db.execute(sql`delete from analytics_events where day < current_date - ${keepDays}::int`);
}
