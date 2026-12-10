# ADR 0004: Job ingestion

- Status: accepted
- Date: 2026-12-10

## Decision

- **One adapter interface** (`src/ingestion/adapter.ts`) covers Greenhouse, Lever and Ashby. An adapter either returns a board's complete job list or throws. Each payload is validated with Zod, so a changed upstream shape raises an error instead of producing a partial list.
- **Greenhouse** uses `/boards/{slug}/departments`. That one call returns every job with its department and leaves out the HTML bodies. A job listed under more than one department is deduped, with the leaf department winning.
- **Idempotent upserts** use the key `(board_id, external_id)`. A SHA-256 content hash of the displayed fields decides whether a row needs writing. Unchanged rows only get `last_seen_at` updated.
- **Closing jobs:** a job is closed only after a fetch has succeeded and the job is missing from it. If the fetch fails, the run is recorded in `sync_runs`, existing jobs stay as they are, and the stale data keeps being served. If a board with 5 or more open jobs suddenly returns an empty list, nothing is closed.
- **Resilience:** each attempt has a 10 s timeout. Retries use exponential backoff with full jitter, up to 3, and only for 429, 5xx and network errors. A circuit breaker per host opens after 5 consecutive failures and stays open for 60 s.
- **Scheduling:** boards go into a priority queue that takes never-synced boards first, then the boards with the oldest last success. Up to 4 boards sync at once. A Postgres advisory lock prevents overlapping runs. GitHub Actions starts the worker every 6 hours. The worker exits with an error when more than half the boards fail.

## Results (local, 2026-12-10)

- First run: 17 boards, 4,269 jobs, 0 failures, about 3.5 s.
- Second run: 0 inserted, 0 updated, 4,269 unchanged, 0 closed.
