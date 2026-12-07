# Base Agent RPC Request Governor

A small, dependency-free Node.js utility for pacing outbound RPC work created by a Base agent.

It limits the number of tasks executing at once and places a hard bound on waiting work. When the queue is full, new work is rejected with a retryable error instead of allowing an unbounded in-memory backlog.

## Install

No package installation is required. The module uses Node.js built-ins only.

## Usage

```js
import { createRequestGovernor } from "./index.mjs";

const governor = createRequestGovernor({
  maxConcurrent: 3,
  maxQueue: 25,
});

const blockNumber = await governor.schedule(async () => {
  const response = await fetch(process.env.BASE_RPC_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "eth_blockNumber",
      params: [],
    }),
  });

  if (!response.ok) {
    throw new Error(`RPC HTTP error: ${response.status}`);
  }

  const payload = await response.json();
  if (payload.error) {
    throw new Error(payload.error.message ?? "RPC request failed");
  }
  return payload.result;
});

console.log(blockNumber);
console.log(governor.getStats());
```

Wrap each outbound RPC operation in `schedule()`. The task's return value or error is passed back to the caller. A rejected task does not stop the queue from draining.

## Configuration

- `maxConcurrent`: maximum number of tasks executing simultaneously (default: `4`).
- `maxQueue`: maximum number of tasks waiting to execute (default: `100`). Set to `0` to reject work whenever all execution slots are occupied.

`getStats()` returns a snapshot of active and queued task counts.

## Tests

```bash
node --test examples/base-agent-rpc-request-governor/index.test.mjs
```

## Scope and limitations

- Limits apply only to this governor instance in this Node.js process. Multiple instances, processes, containers, or hosts are not coordinated.
- This is an outbound client-side safeguard. It does not rate-limit public Base RPC endpoints for other users and is not a network-level DDoS defense.
- It does not implement retries, request timeouts, per-method quotas, or provider failover. Add bounded timeouts and exponential backoff at the application/provider layer.
- A task should represent one bounded unit of work. Do not schedule long-lived streams or unbounded operations through this queue.
- Queue rejection is intentional backpressure; callers should handle it rather than retrying immediately in a tight loop.

The helper does not access wallets or private keys, sign transactions, or broadcast transactions on its own.
