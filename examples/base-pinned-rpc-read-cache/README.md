# Base pinned RPC read cache

A dependency-free Node.js utility for caching selected Base JSON-RPC reads when the request is pinned to a specific block. It is designed for agents and indexers that repeatedly inspect the same historical state.

## Usage

```js
import { createBaseRpcReadCache } from './index.mjs';

const cache = createBaseRpcReadCache({ maxEntries: 256, ttlMs: 15_000 });

const balance = await cache.read(
  { method: 'eth_getBalance', params: [walletAddress, '0x1234'] },
  (request) => rpcClient.request(request),
);
```

## Behavior

- Caches a narrow allowlist of read-only methods, including balance, code, storage, calls, and block/transaction lookups.
- Requires an explicit hexadecimal block number or supported EIP-1898 block-hash reference for state reads.
- Never caches `latest`, `pending`, unpinned reads, or methods outside the allowlist.
- Uses a bounded least-recently-used cache with a configurable TTL.
- Returns structured clones so callers cannot mutate stored cache values.
- Exposes `clear()` and `size` for lifecycle management.
- Accepts an injected clock for deterministic expiry tests.

## Tests

Run with Node.js 20 or later:

```bash
node --test examples/base-pinned-rpc-read-cache/index.test.mjs
```

## Limitations and safety

This is an in-memory cache for one process, not a distributed cache or a source of canonicality guarantees. A block-number-pinned result can become stale if a reorg changes that block; use block-hash references with canonicality requirements where supported, and invalidate/reconcile cached data when your application detects a reorg. The TTL bounds stale retention but does not prove finality. The helper does not send RPC requests itself, access wallets, sign, or broadcast transactions. The caller supplies the RPC function and remains responsible for provider trust and error handling.
