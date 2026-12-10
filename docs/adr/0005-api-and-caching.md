# ADR 0005: API and caching

- Status: accepted
- Date: 2026-12-10

## Layers

1. **CDN**: each JSON response carries `s-maxage` (300 s, or 60 s for job searches) plus `stale-while-revalidate` and `stale-if-error` of up to one day. Each response also has a strong ETag, so clients get a 304 when nothing changed.
2. **Redis**: a read-through cache in `src/lib/cache.ts` keeps values fresh for the TTL and serves them stale for up to a day.
   - **Stampede protection:** a single in-flight load per key per process, plus a Redis `SET NX PX` lock so that only one instance recomputes. Other callers either get the stale value or wait up to about 500 ms for the new one.
   - **On failure:** if the loader throws, the stale value is served. If Redis is down or not ready, the cache is bypassed and the loader goes straight to Postgres.
   - **Invalidation:** after each sync, the worker deletes every `velpo:c:*` key and calls `POST /api/revalidate`, which regenerates ISR pages.
3. **Postgres**: a pooled connection (`DB_POOL_MAX`) with a 5 s `statement_timeout`.

## Endpoints

| Endpoint | Notes |
|---|---|
| `GET /api/companies?bbox=&status=&hiring=` | All companies. Filtering happens in memory on the cached list, so cached entries stay few. |
| `GET /api/companies/:slug` | Valuation history with sources, open-job count by department, sync status. |
| `GET /api/jobs?company=&q=&remote=&department=&cursor=&limit=` | Keyset pagination on `(coalesce(posted_at, first_seen_at), id)`, backed by an expression index. The cursor carries Postgres timestamp text, because JS Dates drop microseconds and would break the ordering. |
| `GET /api/map` | A GeoJSON FeatureCollection, used as the CDN-cached map data. |
| `GET /api/autocomplete?q=` | A trie of company names and job titles, indexed at each word start, with the top 8 kept per node. It is built in each process from a Redis-cached source and rebuilt every 10 minutes. |
| `GET /api/health` | Checks the DB and Redis. Returns 503 only if the DB is down. |
| `POST /api/revalidate` | Requires a bearer secret of at least 32 characters, compared in constant time. |

## Protection

- **Rate limit:** a fixed window per IP and route: Redis `INCR` and `PEXPIRE`, falling back to memory. The default is 120 requests per minute, raised for map and autocomplete. Responses carry `X-RateLimit-*` headers, and a 429 includes `Retry-After`.
- **Validation:** every query parameter is checked with Zod. LIKE wildcards in `q` are escaped, so `%` matches literally.
- **Errors:** responses use the shape `{ error: { code, message } }`. Internal error details are never returned to clients. Each request is logged as structured JSON.

## Measured locally (production build, single instance, 2026-12-10)

- Warm Redis hits: about 10 ms per request for every endpoint.
- Cold first requests: 18 to 93 ms. Autocomplete takes 260 ms the first time, while the trie is built.
- These are one-off measurements. The k6 load test in phase 5 will report p95 under concurrency.
