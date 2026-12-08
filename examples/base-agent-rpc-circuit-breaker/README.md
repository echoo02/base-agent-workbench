# Base Agent RPC Circuit Breaker

A dependency-free Node.js helper that prevents an agent from repeatedly calling an unhealthy Base RPC provider. It wraps a caller-supplied async task and implements the closed, open, and half-open circuit-breaker states.

## Usage

```js
import { createCircuitBreaker, CircuitOpenError } from "./index.mjs";

const breaker = createCircuitBreaker({
  failureThreshold: 3,
  resetTimeoutMs: 15_000,
});

async function readLatestBlock(rpcCall) {
  try {
    return await breaker.execute(() => rpcCall("eth_blockNumber", []));
  } catch (error) {
    if (error instanceof CircuitOpenError) {
      // Skip this provider until its cooldown expires or try another provider.
      console.warn(error.message);
    }
    throw error;
  }
}
```

## Behavior

- **Closed:** calls pass through; consecutive task failures increment the counter.
- **Open:** calls are rejected immediately after the threshold is reached.
- **Half-open:** after the cooldown, one probe is allowed to test recovery.
- A successful probe closes the circuit and resets the failure counter.
- A failed probe reopens the circuit and starts a fresh cooldown.
- The state snapshot is immutable and does not expose endpoint URLs or credentials.

## API

- `createCircuitBreaker(options)` returns `execute(task)` and `getState()`.
- `failureThreshold` defaults to 3 and must be a positive integer.
- `resetTimeoutMs` defaults to 30,000 and must be non-negative.
- `now` defaults to `Date.now` and can be injected for deterministic tests.
- `CircuitOpenError.retryAfterMs` reports the remaining cooldown when a call is rejected.

## Tests

```bash
node --test examples/base-agent-rpc-circuit-breaker/index.test.mjs
```

## Scope and limitations

This is a process-local resilience primitive, not a distributed circuit breaker or a provider health monitor. It does not retry requests, select endpoints, interpret JSON-RPC errors, or guarantee that a provider is healthy. Applications should decide which failures count as provider failures and wrap only the RPC operations they want protected. A circuit breaker should generally be combined with request timeouts, bounded concurrency, and an explicit fallback policy.
