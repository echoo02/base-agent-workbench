# Base JSON-RPC batch client

A dependency-free Node.js helper for sending multiple JSON-RPC requests to a Base-compatible HTTP endpoint in one HTTP round trip.

## Usage

```js
import { sendBaseRpcBatch } from './index.mjs';

const results = await sendBaseRpcBatch({
  rpcUrl: 'https://mainnet.base.org',
  requests: [
    { method: 'eth_chainId' },
    { method: 'eth_blockNumber' },
    { method: 'eth_getBalance', params: ['0xYourAddress', 'latest'] },
  ],
});

for (const item of results) {
  if (item.error) {
    console.error(item.method, item.error);
  } else {
    console.log(item.method, item.result);
  }
}
```

The helper assigns numeric request IDs, matches responses by ID (not array position), and returns results in the same order as the input requests. A JSON-RPC error for one item is returned on that item and does not hide successful sibling results.

## Options

- `rpcUrl`: Base-compatible HTTP or HTTPS JSON-RPC endpoint.
- `requests`: 1–100 request objects with a non-empty `method` and optional array/object `params`.
- `fetchImpl`: optional fetch-compatible implementation, useful for tests and custom transports.
- `timeoutMs`: optional request timeout in milliseconds; defaults to 10,000 and is limited to 120,000.

## Tests

```bash
node --test examples/base-json-rpc-batch-client/index.test.mjs
```

## Important limitations

- JSON-RPC batch support depends on the RPC provider and endpoint. Some providers disable batches or impose request-count and payload-size limits.
- A batch is one HTTP request, not an atomic blockchain operation. Individual methods may observe different chain states unless the methods themselves pin a block parameter.
- Individual JSON-RPC errors are returned in the corresponding result item. Transport, HTTP, malformed-response, duplicate-ID, unexpected-ID, and missing-response failures reject the whole call.
- The helper does not sign, send transactions, access wallets, or guarantee that batching is faster or cheaper than individual requests.
- Use only RPC endpoints you trust; do not include private keys or other secrets in request parameters.
