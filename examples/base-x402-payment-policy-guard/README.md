# Base x402 Payment Policy Guard

A dependency-free Node.js helper that checks x402 v2 payment requirements against an explicit policy before an agent or application chooses a payment option.

It is designed to help prevent an automated payer from accepting an unexpected network, token contract, recipient, amount, or timeout.

## Supported scope

- x402 protocol version 2
- EVM CAIP-2 network identifiers, including Base Mainnet (eip155:8453) and Base Sepolia (eip155:84532)
- The exact payment scheme
- Explicit allowlists for networks, ERC-20 asset addresses, and recipient addresses
- Optional maximum payment amount in atomic token units and maximum timeout
- BigInt-based amount comparisons; no floating-point token arithmetic

## Usage

~~~js
import { selectBaseX402Requirement } from './index.mjs';

const policy = {
  allowedNetworks: ['eip155:8453'],
  allowedAssets: ['0x1111111111111111111111111111111111111111'],
  allowedRecipients: ['0x2222222222222222222222222222222222222222'],
  maxAmountAtomicUnits: '2500000',
  maxTimeoutSeconds: 120,
};

const result = selectBaseX402Requirement(paymentRequired, policy);

if (!result.valid) {
  throw new Error(`Payment requirements rejected: ${result.errors.join('; ')}`);
}

// Pass result.requirement to the next step in your x402 client flow.
console.log(result.requirement);
~~~

The example addresses above are placeholders. Configure the exact token contract and recipient addresses your application trusts. The amount is expressed in the token's smallest units, not human-readable dollars.

## Run tests

~~~bash
node --test examples/base-x402-payment-policy-guard/index.test.mjs
~~~

## Security boundaries

This helper performs local input and policy checks only. It does **not**:

- Verify an x402 payment signature or authorization
- Call a facilitator's /verify or /settle endpoint
- Read balances, allowances, or blockchain state
- Submit transactions or settle payments
- Prove that a token contract is authentic or that a recipient is trustworthy

A passing result means only that the selected requirement matches the policy supplied by your application. Continue with the official x402 verification and settlement flow, and independently verify token and recipient configuration.

## Protocol reference

The implementation follows the x402 v2 PaymentRequired and PaymentRequirements field definitions. See the [x402 v2 specification](https://github.com/x402-foundation/x402/blob/main/specs/x402-specification-v2.md).
