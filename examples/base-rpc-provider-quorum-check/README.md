# Base RPC provider quorum checker

A dependency-free Node.js utility for checking whether multiple Base RPC providers report a consistent chain and block hash. Useful for agents and indexers that want to avoid trusting a single RPC endpoint for a critical read.

## Usage

```js
import { checkBaseRpcProviderQuorum } from './index.mjs';

const result = await checkBaseRpcProviderQuorum([
  { name: 'provider-a', request: (method, params) => rpcA.request({ method, params }) },
  { name: 'provider-b', request: (method, params) => rpcB.request({ method, params }) },
  { name: 'provider-c', request: (method, params) => rpcC.request({ method, params }) },
], {
  expectedChainId: 8453n,
  maxHeadLag: 2n,
  minAgreeing: 2,
});

if (!result.quorumReached) {
  throw new Error('Base RPC providers did not reach block-hash quorum');
}
```

## Checks

- Confirms each provider's chain ID (Base Mainnet by default; Base Sepolia can be selected).
- Compares provider head heights and excludes endpoints beyond the configured lag.
- Fetches the same common block height from eligible providers before comparing hashes.
- Reports agreeing, hash-mismatch, lagging, wrong-chain, and unavailable providers.
- Requires a configurable number of providers to agree on the exact block hash.

## Tests

Run with Node.js 20 or later:

```bash
node --test examples/base-rpc-provider-quorum-check/index.test.mjs
```

## Limitations and safety

This is a provider-consistency signal, not a consensus proof or a guarantee of canonicality. Providers may share upstream infrastructure or return correlated incorrect data. The caller should choose independent providers and apply its own trust policy. The helper performs read-only calls only; it does not sign, submit, or broadcast transactions. A quorum result applies to the reported common block only.
