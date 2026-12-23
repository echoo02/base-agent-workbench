# Base RPC Quantity Codec

A dependency-free helper for parsing, formatting, and normalizing Ethereum JSON-RPC QUANTITY values used by Base RPC endpoints.

## Usage

```js
import { parseRpcQuantity, formatRpcQuantity, normalizeRpcQuantity } from "./index.mjs";

const blockNumber = parseRpcQuantity("0x1234");
console.log(blockNumber); // 4660n

const gasLimit = formatRpcQuantity(30_000_000n);
console.log(gasLimit); // "0x1c9c380"

console.log(normalizeRpcQuantity("0x00")); // "0x0"
```

## Behavior

- Parses canonical `0x`-prefixed hexadecimal quantities into `bigint`.
- Formats non-negative `bigint` values without leading zeroes.
- Normalizes valid hexadecimal digit casing and redundant leading zeroes.
- Rejects malformed values, negative inputs, JavaScript numbers, and values beyond a configurable bit width.
- Defaults to a 256-bit maximum.

## Tests

Run `node --test examples/base-rpc-quantity-codec/index.test.mjs`.

## Safety and scope

This is an offline encoding/decoding utility. It does not connect to Base RPC, submit transactions, access wallets, or sign data. Use it for JSON-RPC QUANTITY fields, not arbitrary DATA fields such as transaction input or bytecode, which have different encoding rules.
