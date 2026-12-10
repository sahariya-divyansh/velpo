-- Keyset pagination for job listings: ORDER BY coalesce(posted_at, first_seen_at) DESC, id DESC
CREATE INDEX IF NOT EXISTS "jobs_open_sort_idx" ON "jobs" ("status", (coalesce("posted_at", "first_seen_at")) DESC, "id" DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "jobs_company_open_sort_idx" ON "jobs" ("company_id", "status", (coalesce("posted_at", "first_seen_at")) DESC, "id" DESC);
