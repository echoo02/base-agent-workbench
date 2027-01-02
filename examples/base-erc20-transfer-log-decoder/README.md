# Base ERC-20 Transfer Log Decoder

Decode standard ERC-20 `Transfer(address,address,uint256)` event logs returned by a Base receipt or `eth_getLogs` response.

## Features

- Supports Base Mainnet (chain ID `8453`) and Base Sepolia (`84532`).
- Decodes indexed sender/recipient addresses and exact uint256 amounts.
- Returns token, transaction, block, and log identifiers in normalized form.
- Optional token, sender, and recipient filters.
- Preserves the RPC `removed` flag so indexers can handle reorg notifications.
- Rejects malformed topics, data, quantities, hashes, and duplicate log identities.

## Usage

```js
import { decodeTransferLogs } from "./index.mjs";

const transfers = decodeTransferLogs({
  chainId: 8453,
  logs: receipt.logs,
  tokenAddress: "0x1111111111111111111111111111111111111111",
  to: "0x3333333333333333333333333333333333333333",
});

for (const transfer of transfers) {
  console.log(transfer.amount, transfer.from, transfer.to);
}
```

The `amount` field is a decimal string in the token's smallest unit. Apply trusted token-decimal metadata separately to display a human-readable amount.

## Test

```bash
node --test examples/base-erc20-transfer-log-decoder/index.test.mjs
```

## Scope and safety

This is an offline log decoder, not a receipt verifier or indexer. It does not call RPC, establish block finality, prove that a log is canonical, or determine token decimals. Consumers should verify chain and contract identity, handle removed logs and reorgs, and wait for their required confirmation depth before treating an event as settled. A syntactically valid log is not proof that a token contract is trustworthy.
