# Base ERC-20 Transfer Calldata Decoder

Decode standard ERC-20 `transfer(address,uint256)` transaction input without connecting to a wallet or RPC endpoint.

## Usage

```js
import { decodeTransferCalldata } from "./index.mjs";

const decoded = decodeTransferCalldata(
  "0xa9059cbb" +
    "0000000000000000000000001234567890abcdef1234567890abcdef12345678" +
    "000000000000000000000000000000000000000000000000000000000000002a"
);

console.log(decoded);
// {
//   selector: "0xa9059cbb",
//   recipient: "0x1234567890abcdef1234567890abcdef12345678",
//   amount: "42",
//   isZeroAddress: false
// }
```

The amount is returned as a base-10 string so large `uint256` values are never rounded by JavaScript floating-point arithmetic.

## Tests

Run from the repository root:

```bash
node --test examples/base-erc20-transfer-calldata-decoder/index.test.mjs
```

## Scope and safety

- Supports only the canonical ERC-20 `transfer(address,uint256)` selector (`0xa9059cbb`).
- Validates exact calldata length and canonical ABI address padding.
- Does not verify token contract identity, balances, allowance, transaction status, or recipient safety.
- Does not call RPC, access a wallet, sign, or broadcast transactions.

This is a calldata decoder, not a transaction simulator or security audit.
