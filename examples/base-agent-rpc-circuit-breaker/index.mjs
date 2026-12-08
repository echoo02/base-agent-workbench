export class CircuitOpenError extends Error {
  constructor(retryAfterMs) {
    super(`RPC circuit is open; retry after ${retryAfterMs}ms`);
    this.name = "CircuitOpenError";
    this.retryAfterMs = retryAfterMs;
  }
}

export function createCircuitBreaker({
  failureThreshold = 3,
  resetTimeoutMs = 30_000,
  now = Date.now,
} = {}) {
  if (!Number.isInteger(failureThreshold) || failureThreshold < 1) {
    throw new TypeError("failureThreshold must be a positive integer");
  }
  if (!Number.isFinite(resetTimeoutMs) || resetTimeoutMs < 0) {
    throw new TypeError("resetTimeoutMs must be a non-negative number");
  }
  if (typeof now !== "function") {
    throw new TypeError("now must be a function");
  }

  let state = "closed";
  let failures = 0;
  let openedAt = null;
  let halfOpenInFlight = false;

  function snapshot() {
    return Object.freeze({
      state,
      failures,
      failureThreshold,
      openedAt,
      halfOpenInFlight,
    });
  }

  async function execute(task) {
    if (typeof task !== "function") {
      throw new TypeError("task must be a function");
    }

    const currentTime = now();
    if (state === "open") {
      const elapsed = currentTime - openedAt;
      if (elapsed < resetTimeoutMs) {
        throw new CircuitOpenError(Math.max(0, resetTimeoutMs - elapsed));
      }
      state = "half-open";
    }

    if (state === "half-open") {
      if (halfOpenInFlight) {
        throw new CircuitOpenError(0);
      }
      halfOpenInFlight = true;
    }

    const wasHalfOpen = state === "half-open";
    try {
      const result = await task();
      state = "closed";
      failures = 0;
      openedAt = null;
      return result;
    } catch (error) {
      failures = wasHalfOpen ? failureThreshold : failures + 1;
      if (wasHalfOpen || failures >= failureThreshold) {
        state = "open";
        openedAt = now();
      }
      throw error;
    } finally {
      if (wasHalfOpen) halfOpenInFlight = false;
    }
  }

  return Object.freeze({
    execute,
    getState: snapshot,
  });
}
