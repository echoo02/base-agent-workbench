# Base x402 Payment Requirements Guard

A dependency-free Node.js helper that inspects an x402 v2 `PaymentRequired` object before an agent considers authorizing a payment.

## What it checks

- Requires protocol version 2 and a valid HTTP(S) resource URL.
- Selects only the `exact` payment scheme on Base Mainnet (`eip155:8453`) or Base Sepolia (`eip155:84532`).
- Validates the token contract and recipient as EVM addresses.
- Requires a positive, canonical integer amount string in atomic token units.
- Validates the timeout and optional `extra` object.
- Supports caller-defined token allowlists, maximum amounts, and maximum timeouts.
- Returns the selected option and its index, or actionable validation errors.

## Usage

```js
import { inspectBaseX402PaymentRequired } from "./index.mjs";

const result = inspectBaseX402PaymentRequired(paymentRequired, {
  allowedAssets: ["0x036cbd53842c5426634e7929541ec2318f3dcf7e"],
  maxAmount: "500000",
  maxTimeoutSeconds: 120,
});

if (!result.valid) {
  throw new Error(`Refusing payment challenge: ${result.errors.join("; ")}`);
}

console.log("Selected x402 option:", result.selected);
```

Amounts are strings representing the smallest token unit. Do not convert them through JavaScript floating-point numbers.

## Tests

```bash
node --test examples/base-x402-payment-requirements-guard/index.test.mjs
```

The tests use Node.js built-ins and need no wallet, private key, network connection, or live RPC endpoint.

## Security scope

This helper is a local input and policy guard only. It does **not** verify an x402 signature, prove that a token contract is trustworthy, check onchain balances, settle a payment, or guarantee that a resource server will honor a payment. Applications must independently verify the asset against trusted configuration and use a trusted x402 client/facilitator for payment verification and settlement. Never authorize a payment solely because this function returns `valid: true`.

Protocol reference: [x402 v2 specification](https://github.com/x402-foundation/x402/blob/main/specs/x402-specification-v2.md).
