# Load test results

The target is 1,000 concurrent users with p95 latency under 500 ms and errors under 1%.

The script is [k6-explore.js](k6-explore.js). Each virtual user follows the same journey:

1. Open the home page (ISR HTML) and `/api/map`, then think for 1 to 3 s.
2. Request autocomplete, a company's detail and that company's jobs, then think for 2 to 5 s.
3. In 40% of journeys, search roles, and in half of those, load page 2 with the cursor.
4. In 20% of journeys, open the ISR company page.
5. Think for 2 to 5 s before starting again.

The ramp is 0 → 250 users over 1 min, 250 → 1,000 over 1 min, a 3 min hold at 1,000, then 30 s down.

## 2026-12-10: local, single instance

**Setup:**

- **Machine:** a laptop with an AMD Ryzen 7 7445HS (12 threads) and 15 GB RAM, running Windows 11.
- **App:** `next start`, a single Node process with no clustering, at commit `32f34ab` plus the Phase 5 changes.
- **Data services:** Postgres 17 with PostGIS 3.5 and Redis 7, both in Docker Desktop on the same laptop.
- **Data:** 20 companies and 4,270 open jobs.
- **No CDN:** every request reaches the origin. In production, the CDN would serve most HTML and `/api/map` responses from the edge, so this setup is harsher than production.
- **Rate limiter:** each virtual user sends its own `X-Forwarded-For`, because real users arrive from distinct IPs. No request was rate-limited.

### Run A: k6 in Docker, reaching the host through `host.docker.internal`

| Metric | Result | Threshold |
|---|---|---|
| Requests | 132,274 (380 req/s) | |
| p95 latency (all) | 384 ms | < 500 ms ✓ |
| p95 latency (API / pages) | 406 / 250 ms | |
| p99 latency | 562 ms | |
| Error rate | **0.97%** (1,290 requests) | < 1% (barely) |

All 1,290 failures were 10 s client timeouts, mostly on `/`. They began once load passed about 500 users. During the same period the server logged no request slower than 1 s and no 5xx response, so the time was lost before requests reached the app. Run B ruled the app out.

Raw output: [2026-12-10-local-1000vu.txt](results/2026-12-10-local-1000vu.txt) and [.json](results/2026-12-10-local-1000vu.json).

### Run B: k6 native on Windows, against the same server

| Metric | Result | Threshold |
|---|---|---|
| Requests | 148,985 (439 req/s) | |
| p95 latency (all) | **62 ms** | < 500 ms ✓ |
| p95 latency (API / pages) | 66 / 38 ms | |
| p99 / max latency | 93 / 313 ms | |
| Error rate | **0.00%** (0 failures) | < 1% ✓ |
| Checks passed | 100% (148,985) | > 99% ✓ |

Raw output: [2026-12-10-local-1000vu-native.txt](results/2026-12-10-local-1000vu-native.txt) and [.json](results/2026-12-10-local-1000vu-native.json).

### Conclusion

- **The app meets the target** on a single local Node instance with Redis in front of Postgres: 1,000 concurrent users, p95 of 62 ms and no errors.
- **Run A's errors came from the test setup.** Docker Desktop's port forwarding drops or delays connections at this rate. Run k6 natively, or on another machine, for meaningful numbers.

### Not yet measured

- **Staging or production:** to be measured after deploy, where serverless cold starts, network latency to managed Postgres and Redis, and the CDN will all change the profile.
- **Degraded mode:** the stale-cache and Redis-down paths are covered by integration tests but not by a load test.
- **The sync worker under load:** the worker was not running during these runs.

## How to run

```sh
pnpm build && pnpm start -p 3100
# native k6 (recommended): https://grafana.com/docs/k6/latest/set-up/install-k6/
k6 run -e BASE_URL=http://localhost:3100 -e PROFILE=load load/k6-explore.js
# PROFILE=smoke runs 20 users for 30 s
```
