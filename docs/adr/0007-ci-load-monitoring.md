# ADR 0007: CI, load testing and monitoring

- Status: accepted (deployment deferred at the owner's request)
- Date: 2026-12-10

## CI (`.github/workflows/ci.yml`)

- **`checks` job:** lint, typecheck and unit tests.
- **`integration` job:** runs against PostGIS and Redis service containers. It migrates and seeds the database, then runs a real job sync against the public ATS APIs. That sync works as an end-to-end test of the adapters, and the worker fails only if more than half of the boards fail. The job then runs the integration tests, builds the app and runs the Playwright e2e tests. The Playwright report is uploaded when the job fails.
- **Scheduled sync** (`sync-jobs.yml`, every 6 h): skips itself until the `DATABASE_URL` secret exists.

## Load testing

- k6 runs the user-journey script in `load/k6-explore.js`. Results, including the failed setup, are recorded in `load/RESULTS.md`.
- On a single local instance with 1,000 concurrent users, p95 was 62 ms with 0% errors.

## Monitoring (what exists now)

- **`/api/health`:** reports the state of the database, Redis and job freshness (the age of the last successful sync).
  - It returns 503 only when the database is down.
  - Redis being down, or jobs older than 13 h (two missed syncs), reports `degraded` with a 200 status.
  - Point an uptime monitor at this endpoint and alert on a non-200 status or on `"status":"degraded"`.
- **Structured JSON logs** (pino):
  - Each API request is logged with route, status, duration and request ID.
  - Requests slower than 1 s and 5xx responses log at `warn`.
  - The worker logs one line per board and a summary line.
- **Response headers:** every API response carries `X-Request-Id` and `Server-Timing: app;dur=…`, so slow requests can be traced from the browser to the logs.
- **Sync failures:**
  - The worker exits non-zero when more than half the boards fail, so the GitHub Actions run fails and GitHub emails the repository owner.
  - Each board's runs are stored in `sync_runs`.

## At deploy time (deferred)

- Choose hosting, managed Postgres and Redis (free tiers only, with the owner's approval).
- Set `DATABASE_URL`, `REDIS_URL`, `REVALIDATE_SECRET` and `SITE_URL` as platform environment variables and repository secrets.
- Add a free uptime monitor on `/api/health`, and a log drain if the platform supports one.
- Re-run the k6 test against staging and append the results to `load/RESULTS.md`.
