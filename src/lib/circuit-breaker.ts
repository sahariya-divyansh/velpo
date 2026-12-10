export class CircuitOpenError extends Error {
  constructor(public readonly key: string) {
    super(`circuit open: ${key}`);
    this.name = "CircuitOpenError";
  }
}

type State = { failures: number; openedAt: number | null; halfOpenInFlight: boolean };

/**
 * Per-key circuit breaker: after `threshold` consecutive failures the key is
 * open for `cooldownMs`; then one trial call is allowed (half-open).
 */
export class CircuitBreaker {
  private readonly states = new Map<string, State>();

  constructor(
    private readonly threshold = 5,
    private readonly cooldownMs = 60_000,
    private readonly now: () => number = Date.now,
  ) {}

  async exec<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const s = this.state(key);
    if (s.openedAt !== null) {
      if (this.now() - s.openedAt < this.cooldownMs || s.halfOpenInFlight) throw new CircuitOpenError(key);
      s.halfOpenInFlight = true;
    }
    try {
      const out = await fn();
      s.failures = 0;
      s.openedAt = null;
      return out;
    } catch (err) {
      s.failures++;
      if (s.openedAt !== null || s.failures >= this.threshold) s.openedAt = this.now();
      throw err;
    } finally {
      s.halfOpenInFlight = false;
    }
  }

  isOpen(key: string): boolean {
    const s = this.states.get(key);
    return !!s && s.openedAt !== null && this.now() - s.openedAt < this.cooldownMs;
  }

  private state(key: string): State {
    let s = this.states.get(key);
    if (!s) {
      s = { failures: 0, openedAt: null, halfOpenInFlight: false };
      this.states.set(key, s);
    }
    return s;
  }
}
