import { CircuitBreaker } from "./circuit-breaker";
import { retry } from "./retry";

export class HttpError extends Error {
  constructor(public readonly status: number, url: string) {
    super(`HTTP ${status} for ${url}`);
    this.name = "HttpError";
  }
}

const breaker = new CircuitBreaker(5, 60_000);

export type FetchJsonOptions = {
  timeoutMs?: number;
  retries?: number;
  fetchImpl?: typeof fetch;
  breaker?: CircuitBreaker;
};

function retryable(err: unknown): boolean {
  if (err instanceof HttpError) return err.status === 429 || err.status >= 500;
  return true; // network errors and timeouts
}

/** GET JSON with per-attempt timeout, retry + backoff on transient errors, and a per-host circuit breaker. */
export async function fetchJson(url: string, opts: FetchJsonOptions = {}): Promise<unknown> {
  const { timeoutMs = 10_000, retries = 3, fetchImpl = fetch } = opts;
  const host = new URL(url).host;
  return (opts.breaker ?? breaker).exec(host, () =>
    retry(
      async () => {
        const res = await fetchImpl(url, {
          headers: { Accept: "application/json", "User-Agent": "velpo-ingest/0.1" },
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!res.ok) throw new HttpError(res.status, url);
        return (await res.json()) as unknown;
      },
      { retries, baseMs: 300, maxMs: 5_000, shouldRetry: retryable },
    ),
  );
}
