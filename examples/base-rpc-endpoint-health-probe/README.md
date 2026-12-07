# Base RPC Endpoint Health Probe

A dependency-free Node.js utility for checking whether an RPC endpoint is responding on the expected Base network.

## What it checks

- Sends read-only `eth_chainId` and `eth_blockNumber` requests.
- Verifies Base Mainnet (8453) or Base Sepolia (84532).
- Measures probe latency and applies a timeout.
- Validates JSON-RPC response IDs, errors, and hexadecimal quantities.
- Returns a structured unhealthy result for provider/network failures.

## Usage

```js
import { findHealthyBaseRpc, probeBaseRpc } from "./index.mjs";

const result = await probeBaseRpc({
  rpcUrl: process.env.BASE_RPC_URL,
  expectedChainId: 8453,
  timeoutMs: 4000,
});

if (!result.healthy) {
  console.error("Base RPC is unhealthy:", result.error);
} else {
  console.log("Base block:", result.blockNumber);
  console.log("Probe latency (ms):", result.latencyMs);
}

const selection = await findHealthyBaseRpc({
  rpcUrls: [process.env.BASE_RPC_PRIMARY, process.env.BASE_RPC_BACKUP].filter(Boolean),
  expectedChainId: 8453,
});
if (!selection.selectedRpcUrl) throw new Error("No healthy Base RPC endpoint is available");
```

## Tests

```bash
node --test examples/base-rpc-endpoint-health-probe/index.test.mjs
```

## Safety and limitations

- Read-only: no wallet access, signing, or transaction submission.
- Endpoint URLs are omitted from probe result objects and error messages to avoid leaking embedded provider credentials.
- The ordered selector stops at the first healthy endpoint; it is not a continuous monitor or load balancer.
- A successful probe confirms only that these two methods responded at probe time. It does not guarantee transaction inclusion, provider honesty, or performance for other methods.
- Applications should apply their own retry/backoff policy when all endpoints are unhealthy.
