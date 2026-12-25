# Base Token Amount Codec

A dependency-free utility for converting human-readable ERC-20 token amounts to integer base units and back without JavaScript floating-point arithmetic.

## Usage

```js
import { parseTokenAmount, formatTokenAmount } from "./index.mjs";

// USDC uses 6 decimals.
const amount = parseTokenAmount("12.345678", 6);
console.log(amount); // 12345678n

console.log(formatTokenAmount(amount, 6)); // "12.345678"
console.log(formatTokenAmount(1_200_000n, 6, { trimTrailingZeros: false }));
// "1.200000"
```

## Behavior

- Accepts plain non-negative decimal strings; exponent notation, signs, whitespace, and malformed values are rejected.
- Converts directly to `bigint` using the token's decimals.
- Rejects excess fractional precision instead of silently rounding.
- Formats integer units exactly, optionally preserving trailing zeroes.
- Supports token decimal counts from 0 through 255.

## Tests

Run `node --test examples/base-token-amount-codec/index.test.mjs`.

## Safety and scope

This utility does not query token metadata or verify that the supplied decimals match a deployed token. Obtain decimals from a trusted token contract or configuration. It does not create transactions, access wallets, sign, or broadcast. Never use JavaScript `Number` for token accounting.
