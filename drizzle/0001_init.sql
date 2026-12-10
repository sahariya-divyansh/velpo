CREATE TYPE "public"."ats_provider" AS ENUM('greenhouse', 'lever', 'ashby');--> statement-breakpoint
CREATE TYPE "public"."company_status" AS ENUM('private', 'public', 'acquired');--> statement-breakpoint
CREATE TYPE "public"."job_status" AS ENUM('open', 'closed');--> statement-breakpoint
CREATE TYPE "public"."valuation_kind" AS ENUM('primary_round', 'tender_offer', 'secondary', 'acquisition');--> statement-breakpoint
CREATE TABLE "companies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"website" text NOT NULL,
	"status" "company_status" NOT NULL,
	"founded_year" integer,
	"address" text NOT NULL,
	"address_source_url" text NOT NULL,
	"location" geometry(point, 4326) NOT NULL,
	"geocode_source" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "companies_slug_fmt" CHECK ("companies"."slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
	CONSTRAINT "companies_founded_year_range" CHECK ("companies"."founded_year" IS NULL OR "companies"."founded_year" BETWEEN 1900 AND 2100),
	CONSTRAINT "companies_website_https" CHECK ("companies"."website" LIKE 'https://%'),
	CONSTRAINT "companies_address_src_https" CHECK ("companies"."address_source_url" LIKE 'https://%')
);
--> statement-breakpoint
CREATE TABLE "company_ats_boards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"provider" "ats_provider" NOT NULL,
	"board_slug" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"last_synced_at" timestamp with time zone,
	"last_success_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"board_id" uuid NOT NULL,
	"external_id" text NOT NULL,
	"title" text NOT NULL,
	"department" text,
	"location_text" text,
	"remote" boolean DEFAULT false NOT NULL,
	"url" text NOT NULL,
	"content_hash" text NOT NULL,
	"status" "job_status" DEFAULT 'open' NOT NULL,
	"posted_at" timestamp with time zone,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "jobs_closed_consistency" CHECK (("jobs"."status" = 'closed') = ("jobs"."closed_at" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "sync_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"board_id" uuid NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"ok" boolean,
	"fetched" integer,
	"upserted" integer,
	"closed" integer,
	"error" text
);
--> statement-breakpoint
CREATE TABLE "valuations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"amount_usd" bigint NOT NULL,
	"as_of" date NOT NULL,
	"kind" "valuation_kind" NOT NULL,
	"round" text,
	"source_url" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "valuations_amount_pos" CHECK ("valuations"."amount_usd" > 0),
	CONSTRAINT "valuations_source_https" CHECK ("valuations"."source_url" LIKE 'https://%')
);
--> statement-breakpoint
ALTER TABLE "company_ats_boards" ADD CONSTRAINT "company_ats_boards_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_board_id_company_ats_boards_id_fk" FOREIGN KEY ("board_id") REFERENCES "public"."company_ats_boards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sync_runs" ADD CONSTRAINT "sync_runs_board_id_company_ats_boards_id_fk" FOREIGN KEY ("board_id") REFERENCES "public"."company_ats_boards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "valuations" ADD CONSTRAINT "valuations_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "companies_slug_uq" ON "companies" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "companies_location_gist" ON "companies" USING gist ("location");--> statement-breakpoint
CREATE INDEX "companies_name_trgm" ON "companies" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE UNIQUE INDEX "ats_provider_slug_uq" ON "company_ats_boards" USING btree ("provider","board_slug");--> statement-breakpoint
CREATE INDEX "ats_company_idx" ON "company_ats_boards" USING btree ("company_id");--> statement-breakpoint
CREATE UNIQUE INDEX "jobs_board_external_uq" ON "jobs" USING btree ("board_id","external_id");--> statement-breakpoint
CREATE INDEX "jobs_status_company_idx" ON "jobs" USING btree ("status","company_id");--> statement-breakpoint
CREATE INDEX "jobs_status_id_idx" ON "jobs" USING btree ("status","id");--> statement-breakpoint
CREATE INDEX "jobs_title_trgm" ON "jobs" USING gin ("title" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "sync_runs_board_started_idx" ON "sync_runs" USING btree ("board_id","started_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "valuations_company_asof_kind_uq" ON "valuations" USING btree ("company_id","as_of","kind");--> statement-breakpoint
CREATE INDEX "valuations_company_asof_idx" ON "valuations" USING btree ("company_id","as_of" DESC NULLS LAST);