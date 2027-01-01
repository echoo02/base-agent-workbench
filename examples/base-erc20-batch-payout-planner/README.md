# Base ERC-20 batch payout planner

A dependency-free Node.js helper that prepares a bounded batch of unsigned ERC-20 transfer requests for Base Mainnet or Base Sepolia.

It reuses the repository's exact-precision transfer calldata builder, rejects duplicate recipient addresses, enforces a configurable recipient-count limit, and can enforce an exact aggregate token-amount ceiling.

## Networks

| Network | Chain ID |
| --- | ---: |
| Base Mainnet | 8453 |
| Base Sepolia | 84532 |

## Usage

```js
import { planBaseErc20BatchPayout } from "./index.mjs";

const plan = planBaseErc20BatchPayout({
  chainId: 8453,
  tokenAddress: process.env.USDC_ADDRESS,
  decimals: 6,
  maxRecipients: 50,
  maxTotalAmount: "250",
  payments: [
    { recipientAddress: "0x2222222222222222222222222222222222222222", amount: "12.50" },
    { recipientAddress: "0x3333333333333333333333333333333333333333", amount: "0.75" },
  ],
});

console.log(plan.totalAmount, plan.recipientCount);
console.log(plan.transfers); // unsigned transaction requests
```

Each transfer contains the ERC-20 token contract as `to`, zero native `value`, and ABI-encoded `transfer(address,uint256)` calldata. The plan includes the exact aggregate base-unit amount and normalized decimal total.

## Tests

Run:

```bash
node --test index.test.mjs
```

## Safety and limitations

- Offline planning only: no RPC calls, wallet access, private-key handling, signing, approvals, or broadcasting.
- This creates individual ERC-20 transfer requests; it does not create an atomic multi-send transaction.
- The caller must independently verify the token contract, chain, recipient list, token decimals, balances, and authorization before signing.
- Duplicate detection is case-insensitive address-string comparison; it does not validate checksummed address casing.
- A valid plan does not guarantee that any transfer will succeed. Token behavior, balances, fees, and recipient restrictions are not queried.
