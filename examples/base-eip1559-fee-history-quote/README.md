# Base EIP-1559 fee history quote

A dependency-free, read-only Node.js helper that builds an advisory EIP-1559 fee quote for Base Mainnet or Base Sepolia using `eth_feeHistory`.

## What it does

- Confirms the RPC endpoint is connected to Base Mainnet (8453) or Base Sepolia (84532).
- Samples a configurable number of recent blocks and requests one priority-fee percentile.
- Uses the median observed priority fee to reduce sensitivity to a single unusual block.
- Uses the next base-fee value returned by `eth_feeHistory`, applies configurable basis-point multipliers, and returns integer wei values as decimal strings.
- Optionally caps the suggested priority fee with a caller-supplied `bigint`.

## Usage

```js
import { quoteBaseEip1559Fees } from './index.mjs';

const quote = await quoteBaseEip1559Fees({
  rpcUrl: process.env.BASE_RPC_URL,
  blockCount: 10,
  rewardPercentile: 50,
  baseFeeMultiplierBps: 20000, // 2x next base fee
  priorityFeeMultiplierBps: 12000, // 1.2x observed median
});

console.log(quote.maxFeePerGasWei, quote.maxPriorityFeePerGasWei);
```

Run the mocked tests with Node.js:

```bash
node --test examples/base-eip1559-fee-history-quote/index.test.mjs
```

## Limitations and safety

- This is a backward-looking advisory quote, not a guarantee of inclusion or a prediction of future network conditions.
- The median is calculated across the per-block reward values returned for the requested percentile; it is not a network-wide mempool measurement.
- Multipliers are caller policy, not protocol requirements. Tune them for the application's latency and cost preferences.
- Only Base Mainnet and Base Sepolia are accepted.
- The helper performs read-only JSON-RPC calls. It does not access wallets, sign, approve, or broadcast transactions.
- Values are handled with `BigInt` and returned as decimal strings; no floating-point fee arithmetic is used.
