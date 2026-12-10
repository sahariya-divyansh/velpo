import { describe, expect, it, vi } from "vitest";
import { CircuitBreaker, CircuitOpenError } from "./circuit-breaker";
import { fetchJson, HttpError } from "./http";
import { drain, PriorityQueue } from "./priority-queue";
import { retry } from "./retry";

const noSleep = async () => {};

describe("retry", () => {
  it("retries until success", async () => {
    let n = 0;
    const out = await retry(async () => {
      if (++n < 3) throw new Error("boom");
      return "ok";
    }, { retries: 5, baseMs: 1, maxMs: 1, sleep: noSleep });
    expect(out).toBe("ok");
    expect(n).toBe(3);
  });

  it("stops on non-retryable errors", async () => {
    const fn = vi.fn(async () => {
      throw new HttpError(404, "u");
    });
    await expect(retry(fn, { retries: 3, baseMs: 1, maxMs: 1, sleep: noSleep, shouldRetry: () => false })).rejects.toThrow("404");
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("uses capped exponential backoff with jitter", async () => {
    const waits: number[] = [];
    await expect(
      retry(async () => { throw new Error("x"); }, {
        retries: 4, baseMs: 100, maxMs: 500, random: () => 0.999, sleep: async (ms) => { waits.push(ms); },
      }),
    ).rejects.toThrow();
    expect(waits).toEqual([99, 199, 399, 499]);
  });
});

describe("CircuitBreaker", () => {
  it("opens after threshold, rejects fast, then half-opens after cooldown", async () => {
    let t = 0;
    const cb = new CircuitBreaker(2, 1000, () => t);
    const fail = () => cb.exec("h", async () => { throw new Error("down"); });
    await expect(fail()).rejects.toThrow("down");
    await expect(fail()).rejects.toThrow("down");
    await expect(cb.exec("h", async () => 1)).rejects.toBeInstanceOf(CircuitOpenError);
    expect(cb.isOpen("h")).toBe(true);
    t = 1500;
    await expect(cb.exec("h", async () => 1)).resolves.toBe(1);
    expect(cb.isOpen("h")).toBe(false);
  });

  it("re-opens immediately if the half-open trial fails", async () => {
    let t = 0;
    const cb = new CircuitBreaker(1, 1000, () => t);
    await expect(cb.exec("h", async () => { throw new Error("a"); })).rejects.toThrow();
    t = 2000;
    await expect(cb.exec("h", async () => { throw new Error("b"); })).rejects.toThrow("b");
    await expect(cb.exec("h", async () => 1)).rejects.toBeInstanceOf(CircuitOpenError);
  });
});

describe("fetchJson", () => {
  it("retries 5xx then succeeds", async () => {
    let n = 0;
    const fetchImpl = vi.fn(async () => (++n < 2 ? new Response("", { status: 503 }) : Response.json({ ok: 1 })));
    const out = await fetchJson("https://api.test/x", { fetchImpl: fetchImpl as unknown as typeof fetch, breaker: new CircuitBreaker() });
    expect(out).toEqual({ ok: 1 });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("does not retry 404", async () => {
    const fetchImpl = vi.fn(async () => new Response("", { status: 404 }));
    await expect(
      fetchJson("https://api.test/y", { fetchImpl: fetchImpl as unknown as typeof fetch, breaker: new CircuitBreaker() }),
    ).rejects.toBeInstanceOf(HttpError);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

describe("PriorityQueue", () => {
  it("pops in priority order, FIFO among equals", () => {
    const q = new PriorityQueue<string>();
    q.push("c", 3); q.push("a1", 1); q.push("b", 2); q.push("a2", 1); q.push("z", 0);
    expect([q.pop(), q.pop(), q.pop(), q.pop(), q.pop(), q.pop()]).toEqual(["z", "a1", "a2", "b", "c", undefined]);
  });

  it("drain respects concurrency", async () => {
    const q = new PriorityQueue<number>();
    for (let i = 0; i < 10; i++) q.push(i, i);
    let inFlight = 0;
    let peak = 0;
    const order: number[] = [];
    await drain(q, 3, async (i) => {
      inFlight++; peak = Math.max(peak, inFlight); order.push(i);
      await new Promise((r) => setTimeout(r, 2));
      inFlight--;
    });
    expect(peak).toBe(3);
    expect(order.slice(0, 3)).toEqual([0, 1, 2]);
    expect(order).toHaveLength(10);
  });
});
