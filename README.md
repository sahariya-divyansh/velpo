# Velpo

A map of San Francisco startups with company details, sourced valuations and open jobs, built for students and job seekers.

## Architecture

A modular monolith: one deployable web app plus a separate ingestion worker that shares the same domain code.

```mermaid
flowchart LR
  subgraph Web["Next.js web (stateless)"]
    UI[UI / pages] --> API[API routes]
    API --> SVC[services]
  end
  subgraph Worker["Ingestion worker (separate process)"]
    SYNC[sync scheduler] --> ADP[ATS adapters<br/>Greenhouse · Lever · Ashby]
    SYNC --> SVC2[services]
  end
  SVC --> REPO[repositories]
  SVC2 --> REPO
  REPO --> PG[(Postgres + PostGIS)]
  SVC --> REDIS[(Redis cache)]
  GHA[GitHub Actions<br/>every 6h] --> SYNC
  CDN[CDN] --> UI
```

Layers live in `src/`:

| Layer | Path | Responsibility |
|---|---|---|
| domain | `src/domain` | Types, Zod schemas, pure rules (e.g. valuation display) |
| repositories | `src/repositories` | All SQL; idempotent upserts |
| services | `src/services` | Use cases built from domain and repositories |
| db | `src/db` | Drizzle schema and pooled client |
| api / ui | `src/app` | Next.js routes and pages |

## Data rules

- Each company record has an address with a source URL. Coordinates come from OpenStreetMap Nominatim, and the seed rejects any point outside San Francisco.
- Each valuation has `source_url` and `as_of`, and the database enforces both. A company with no sourced valuation shows **Undisclosed**.
- Companies, addresses and figures are never invented. Seed data is in [data/companies.json](data/companies.json).

## Local development

Requires Node 24, pnpm and Docker.

```sh
cp .env.example .env
docker compose up -d          # Postgres+PostGIS, Redis, Mailpit (local email inbox)
pnpm install
pnpm db:migrate
pnpm db:seed
pnpm dev
```

Job sync (the worker runs as a separate process; GitHub Actions starts it every 6 hours):

```sh
pnpm worker:sync          # skips boards that synced successfully in the last hour
pnpm worker:sync --force
```

The scheduled workflow skips itself until the `DATABASE_URL` repository secret is set. That secret is added at deploy time in phase 5.

Tests:

```sh
pnpm test        # unit tests
pnpm test:int    # integration tests (needs a migrated database)
pnpm build && pnpm test:e2e   # Playwright, desktop and mobile (first time: npx playwright install chromium)
pnpm lint && pnpm typecheck
```

Map tiles: [OpenFreeMap](https://openfreemap.org) © OpenMapTiles, with data from OpenStreetMap.

## API

| Endpoint | Purpose |
|---|---|
| `GET /api/companies` | Company list, with optional `bbox`, `status` and `hiring` filters |
| `GET /api/companies/:slug` | Company detail, valuation history (with sources) and departments |
| `GET /api/jobs` | Open jobs, filterable by `company`, `q`, `remote` and `department`, with cursor pagination |
| `GET /api/map` | GeoJSON for the map |
| `GET /api/autocomplete?q=` | Suggestions for companies and job titles |
| `GET /api/health` | Database and Redis status |

The caching layers and rate limiting are described in [ADR 0005](docs/adr/0005-api-and-caching.md).

## Contributions and admin

- **Public forms:** visitors can submit a startup at `/submit` or report an error from any company page. Nothing changes on the site until an editor approves it.
- **Accounts:** visitors sign in with an emailed link; there are no passwords. Signed-in users can save jobs and get daily email alerts for a company or a search. Locally, emails go to Mailpit at http://localhost:8025, and nothing is sent to real inboxes. See [ADR 0009](docs/adr/0009-accounts-saved-jobs-alerts.md).
- **Admin:** editors review submissions at `/admin`. Admin access comes from listing the editor's email in `ADMIN_EMAILS`. Approved changes are validated with the same source rules as the seed data and recorded in an audit log. "Export companies.json" downloads the current data so it can be committed back to the repository.
- **Seeding:** `pnpm db:seed` only inserts companies that are missing, so admin edits survive. `pnpm db:seed --force` resets every company to the file.
- **Analytics:** first-party and cookieless, and nothing is recorded when the browser sends Do Not Track or Global Privacy Control. See [ADR 0008](docs/adr/0008-seo-analytics-submissions.md).

## Quality

- **CI:** GitHub Actions runs lint, typecheck and unit tests, then integration and e2e tests against Postgres and Redis service containers.
- **Load test:** at 1,000 concurrent users on one local instance, p95 was 62 ms with 0% errors. Results and methodology, including a run that failed because of the test setup, are in [load/RESULTS.md](load/RESULTS.md).
- **Health:** `GET /api/health` reports the database, Redis and job freshness.

## Decisions

See [docs/adr](docs/adr).
