# Base Bounded Event Log Scanner

A dependency-free, read-only Node.js utility for scanning contract event logs on Base Mainnet or Base Sepolia over a bounded block range.

The scanner verifies the RPC chain ID, splits the requested range into chunks no larger than a configured maximum, applies optional contract-address and topic filters, validates returned log entries, and deduplicates logs by block hash, transaction hash, and log index.

## Usage

```js
import { createBaseLogScanner } from "./index.mjs";

const scanner = createBaseLogScanner({
  rpcUrl: process.env.BASE_RPC_URL,
  expectedChainId: 8453, // 84532 for Base Sepolia
  maxBlockRange: 1_000,
});

const result = await scanner.scan({
  fromBlock: "25000000",
  toBlock: "25001000",
  address: "0xYourContractAddress",
  topics: ["0xYourEventSignatureTopic"],
});

console.log(result.logCount, result.logs);
```

## API

- `createBaseLogScanner({ rpcUrl, expectedChainId, fetchImpl?, timeoutMs?, maxBlockRange? })` creates a scanner. Only Base Mainnet (8453) and Base Sepolia (84532) are accepted.
- `scan({ fromBlock, toBlock, address?, topics? })` queries an inclusive block range. Block numbers must be non-negative decimal integer strings.
- `address` may be one address or a non-empty array of addresses.
- `topics` follows the JSON-RPC positional topic-filter format. Use `null` for a wildcard and an array for alternatives at one position.
- `maxBlockRange` defaults to 2,000 blocks per RPC request. Choose a lower value if your provider imposes stricter limits.

## Tests

```bash
node --test examples/base-bounded-log-scanner/index.test.mjs
```

## Limitations and safety

- This helper only calls `eth_chainId` and `eth_getLogs`. It does not access wallets or private keys, sign transactions, or broadcast transactions.
- The scan is not an atomic snapshot. New blocks may arrive while a multi-range scan is running; use a fixed end block and re-scan the tail if you need a consistent indexing workflow.
- RPC providers may enforce different range, response-size, and rate limits. A provider error is surfaced to the caller; reduce `maxBlockRange` or narrow the query when needed.
- Log data is returned as supplied by the RPC endpoint. Decode event data and independently verify contract identity before making payment or authorization decisions.
