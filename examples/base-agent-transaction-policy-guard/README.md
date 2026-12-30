# Base Agent Transaction Policy Guard

A dependency-free Node.js helper that checks an unsigned transaction against an explicit authorization policy for Base Mainnet or Base Sepolia.

## What it checks

- Sender and recipient address allowlists.
- Contract creation is rejected.
- Calldata function selector allowlist (including an explicit `0x` entry for empty calldata).
- Maximum native-token value in wei.
- Optional transaction gas limit.
- Policy chain ID is restricted to Base Mainnet (8453) or Base Sepolia (84532).

The result includes each check, failed check names, and a single `approved` decision. All value and gas comparisons use `BigInt` to avoid floating-point precision loss.

## Usage

```js
import { evaluateBaseTransactionPolicy } from './index.mjs';

const decision = evaluateBaseTransactionPolicy({
  transaction: {
    from: process.env.AGENT_ADDRESS,
    to: '0xYourApprovedContract',
    data: '0xa9059cbb...',
    value: '0x0',
    gas: '0x186a0',
  },
  policy: {
    chainId: 8453,
    allowedSenders: [process.env.AGENT_ADDRESS],
    allowedRecipients: ['0xYourApprovedContract'],
    allowedSelectors: ['0xa9059cbb'],
    maxValueWei: '0',
    maxGasLimit: 200000n,
  },
});

if (!decision.approved) {
  throw new Error(`Transaction blocked: ${decision.failedChecks.join(', ')}`);
}
// Present the exact transaction for authorization; this helper never signs it.
```

Run tests:

```bash
node --test examples/base-agent-transaction-policy-guard/index.test.mjs
```

## Safety notes

- This is a local policy evaluator; it does not connect to an RPC endpoint, simulate execution, sign, or broadcast.
- The policy must be supplied by a trusted configuration source. An agent must not be allowed to silently loosen its own limits.
- A selector allowlist does not validate ABI arguments or prove that a contract is safe.
- Re-check the exact transaction and policy immediately before requesting a wallet signature. A passing result is not a substitute for user authorization or transaction simulation.
