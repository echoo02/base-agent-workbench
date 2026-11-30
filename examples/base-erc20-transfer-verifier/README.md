# Base ERC-20 transfer receipt verifier

A dependency-free Node.js utility that checks whether a mined transaction on Base emitted a specific ERC-20 `Transfer(address,address,uint256)` event.

This is useful for an agent or payment service that needs to verify the token contract, sender, recipient, and exact raw token amount from the transaction receipt instead of treating a transaction hash alone as proof of payment.

## Networks

| Network | Chain ID |
| --- | ---: |
| Base Mainnet | 8453 |
| Base Sepolia | 84532 |

## Requirements

- Node.js 20 or newer (uses built-in `fetch`).
- An HTTP(S) JSON-RPC endpoint for the selected Base network.
- The transaction hash, verified token contract address, sender, recipient, and expected amount in raw token units.

## Use as a module

```js
import { verifyBaseErc20Transfer } from "./index.mjs";

const result = await verifyBaseErc20Transfer({
  rpcUrl: process.env.BASE_RPC_URL,
  chainId: 8453,
  txHash: "0xYOUR_TRANSACTION_HASH",
  tokenAddress: process.env.USDC_ADDRESS,
  fromAddress: "0xSENDER_ADDRESS",
  toAddress: "0xRECIPIENT_ADDRESS",
  amountRaw: "1250000", // e.g. 1.25 tokens when decimals = 6
});

if (!result.transferVerified) {
  throw new Error(result.reason);
}

console.log(result);
```

The function first checks `eth_chainId`, then reads `eth_getTransactionReceipt`. It only reports a verified transfer when the receipt succeeded and contains a matching event emitted by the specified token contract.

## Result behavior

- `mined: false`: the RPC endpoint returned no receipt yet.
- `successful: false`: the receipt indicates a reverted transaction.
- `transferVerified: true`: at least one matching event was found.
- `transferVerified: false`: no event matched all expected fields.

`amountRaw` must be a non-negative integer string in the token's smallest units. For a six-decimal token, `1250000` represents 1.25 tokens. The utility deliberately does not infer token decimals or assume a token address.

## Tests

Run the offline mocked test suite:

```bash
node --test index.test.mjs
```

## Safety and limitations

- Read-only: uses `eth_chainId` and `eth_getTransactionReceipt`; it does not connect to a wallet, access private keys, sign, approve, or broadcast transactions.
- Verify the token contract address independently. Any contract can emit an event with the standard Transfer signature.
- This checks the receipt's event log, not the economic behavior or trustworthiness of the token contract.
- A pending result may mean the transaction is not yet mined or is not visible to the selected RPC endpoint.
- A successful event check is not a guarantee against chain reorganizations; applications with higher assurance requirements should also wait for suitable confirmation depth.
