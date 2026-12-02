# Base ERC-20 approval calldata builder

Build an unsigned ERC-20 `approve(address,uint256)` transaction request for Base Mainnet (8453) or Base Sepolia (84532).

## Usage

```js
import { buildBaseErc20Approve } from './index.mjs';

const request = buildBaseErc20Approve({
  chainId: 8453,
  tokenAddress: '0x1111111111111111111111111111111111111111',
  spenderAddress: '0x2222222222222222222222222222222222222222',
  amount: '1000000', // raw token units; use the token's actual decimals
});

console.log(request);
```

Set `amount: '0'` to encode an allowance revocation. Amounts are raw integer token units; this module deliberately does not guess token decimals or convert display amounts.

## Test

```bash
node --test examples/base-erc20-approve-calldata/index.test.mjs
```

## Safety

This is an offline encoder only. It does not connect to RPC or wallets, request approvals, access private keys, sign, or broadcast transactions. An approval grants the spender permission to transfer tokens up to the approved amount. Verify the chain, token contract, spender address, and raw amount independently before signing. Prefer the smallest practical allowance and revoke unused approvals when appropriate.
