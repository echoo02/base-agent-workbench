# Base Agent Transaction Preflight

A dependency-free Node.js helper that performs a read-only preflight for an unsigned transaction on Base Mainnet or Base Sepolia.

## What it does

1. Checks the RPC chain ID is Base Mainnet (8453) or Base Sepolia (84532).
2. Calls `eth_call` against the latest state to detect execution reverts before requesting a gas estimate.
3. Calls `eth_estimateGas` only after simulation succeeds.
4. Compares the estimate against a configurable gas ceiling.
5. Applies a per-request timeout and validates JSON-RPC response IDs and errors.

## Usage

```js
import { preflightBaseTransaction } from './index.mjs';

const result = await preflightBaseTransaction({
  rpcUrl: process.env.BASE_RPC_URL,
  transaction: {
    from: '0xYourSenderAddress',
    to: '0xTargetContractAddress',
    data: '0x',
    value: '0x0',
  },
  maxGasLimit: 500_000n,
});

console.log(result);
if (!result.readyForReview) {
  throw new Error('Estimated gas exceeds the configured ceiling');
}
```

Run the tests with:

```bash
node --test examples/base-agent-transaction-preflight/index.test.mjs
```

## Safety and limitations

- Read-only: this helper does not request wallet access, read private keys, sign, approve, or broadcast transactions.
- Simulation is not a guarantee: chain state, fees, and execution conditions can change before inclusion.
- The RPC provider's `eth_call` and `eth_estimateGas` behavior and limits apply.
- A successful simulation does not establish that the target contract or token is trustworthy.
- The gas ceiling is a caller-defined guardrail, not a fee quote or protocol-enforced limit.
- Applications must still show the exact transaction to the user or agent policy layer and obtain the required authorization before signing or submitting it.
