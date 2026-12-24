# Base RPC Batch Correlator

A dependency-free helper that matches JSON-RPC batch responses to their original requests by ID and restores request order. This is useful when an agent batches read-only Base RPC calls: response array order is not a reliable correlation mechanism.

## Usage

```js
import { correlateRpcBatch } from "./index.mjs";

const requests = [
  { jsonrpc: "2.0", id: 1, method: "eth_blockNumber" },
  { jsonrpc: "2.0", id: "balance", method: "eth_getBalance", params: ["0xabc", "latest"] },
];

// Pass the response array returned by your RPC transport.
const ordered = correlateRpcBatch(requests, [
  { jsonrpc: "2.0", id: "balance", result: "0x2a" },
  { jsonrpc: "2.0", id: 1, result: "0x123" },
]);

console.log(ordered[0].result); // "0x123"
console.log(ordered[1].result); // "0x2a"
```

## Validation

- Supports string and safe-integer request IDs.
- Rejects duplicate request IDs and duplicate or unexpected response IDs.
- Rejects missing responses rather than silently returning a partial batch.
- Requires exactly one of `result` or `error` on each response; `null` is a valid result.
- Validates the standard integer `code` and string `message` fields on JSON-RPC errors.
- Returns the original response objects in request order, preserving result and error payloads.

## Tests

Run `node --test examples/base-rpc-batch-correlator/index.test.mjs`.

## Safety and scope

This utility only validates and correlates response objects supplied by the caller. It does not send RPC requests, retry failed calls, access wallets, sign transactions, or broadcast transactions. The caller remains responsible for transport errors and JSON-RPC version validation.
