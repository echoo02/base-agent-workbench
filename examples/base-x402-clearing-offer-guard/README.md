# Base x402 Clearing Offer Guard

A dependency-free Node.js helper for checking an x402 `clearing` payment offer before an agent selects it.

The current example targets the documented Base Sepolia clearing integration and validates the advertised offer shape:

- `scheme` must be `clearing`.
- `network` must be `eip155:84532` (Base Sepolia).
- `payTo` must be a valid EVM address.
- `price` must be a positive USD string with up to six decimal places (for example, `$0.00001`).
- An optional `maxPrice` policy rejects offers above the caller's ceiling.

Prices are converted to integer micro-dollars using `BigInt`; no floating-point arithmetic is used.

## Usage

```js
import { inspectBaseX402ClearingOffer } from "./index.mjs";

const result = inspectBaseX402ClearingOffer({
  scheme: "clearing",
  price: "$0.00001",
  network: "eip155:84532",
  payTo: "0xa88c5F9A6BE2D5985D7EB395b1906583A4C0ada3",
}, {
  maxPrice: "$0.01",
});

if (!result.valid) {
  throw new Error(`Rejecting clearing offer: ${result.errors.join("; ")}`);
}

console.log(result.selected);
```

## Tests

```bash
node --test examples/base-x402-clearing-offer-guard/index.test.mjs
```

## Security scope

This is an advertised-offer and local price-policy check only. It does not discover or pin a clearing operator deployment, verify operator signatures or receipts, check deposited spendable balance, sign payments, or settle them. Before paying, use the official `@x402/base` clearing client and a trusted facilitator/operator configuration. Keep wallet authorization and session-wide spend limits independent of offer-provided data.

References:
- [Base Micropayments](https://www.base.org/chain/micropayments)
- [@x402/base package](https://www.npmjs.com/package/@x402/base)
