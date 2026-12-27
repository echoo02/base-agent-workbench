# Base RPC read retry policy

A dependency-free Node.js helper for retrying transient failures from Base JSON-RPC providers. It is intentionally restricted to an allowlist of read-only Ethereum RPC methods, so a retry cannot accidentally submit the same transaction twice.

## Features

- Retries network failures and HTTP 429, 500, 502, 503, and 504 responses.
- Honors `Retry-After` when supplied and caps the wait to a caller-defined maximum.
- Uses bounded exponential backoff with injectable jitter, clock, and sleep functions for deterministic tests.
- Validates JSON-RPC response IDs and surfaces JSON-RPC application errors without retrying them.
- Supports `AbortSignal` and configurable attempt/delay limits.

## Usage

```js
import { requestBaseRpcWithRetry } from './index.mjs';

const blockNumber = await requestBaseRpcWithRetry({
  rpcUrl: process.env.BASE_RPC_URL,
  method: 'eth_blockNumber',
  maxAttempts: 4,
  baseDelayMs: 150,
  maxDelayMs: 2000,
});

console.log(blockNumber);
```

Run the offline mocked tests:

```bash
node --test examples/base-rpc-read-retry-policy/index.test.mjs
```

## Safety and limitations

- Only allowlisted read-only methods are accepted. Methods such as `eth_sendRawTransaction` are rejected.
- JSON-RPC application errors, malformed responses, and non-retryable HTTP statuses fail immediately.
- Retry policy is for transient transport/provider failures; it does not guarantee RPC availability or transaction inclusion.
- The helper does not sign, approve, or broadcast transactions.
