# Base ERC-20 Approval Risk Analyzer

Decode and inspect an unsigned ERC-20 `approve(address,uint256)` calldata payload before it is submitted.

## Usage

```js
import { analyzeApprovalCalldata } from "./index.mjs";

const report = analyzeApprovalCalldata("0x095ea7b3" + "<64-hex-character-spender>" + "<64-hex-character-amount>");
console.log(report);
```

The analyzer returns the spender, exact raw allowance amount as a decimal string, zero/unlimited flags, and warnings. It highlights maximum `uint256` approvals and zero-address spenders. A zero amount is identified as an allowance reset/revocation.

## Tests

Run from the repository root:

```bash
node --test examples/base-approval-risk-analyzer/index.test.mjs
```

No network connection or external package is required.

## Safety and limitations

This is an offline calldata decoder, not a transaction simulator or security audit. It does not connect to RPC, inspect token or spender reputation, access a wallet, sign, or broadcast. It only recognizes the standard ERC-20 `approve(address,uint256)` selector and canonical ABI encoding. Verify the token contract and spender independently before approving.
