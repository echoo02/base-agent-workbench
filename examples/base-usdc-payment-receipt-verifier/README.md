# Base USDC Payment Receipt Verifier

A dependency-free, read-only Node.js helper for checking whether a transaction on Base contains the expected ERC-20 payment.

The verifier checks the configured chain ID, transaction receipt status, canonical block hash, token contract address, Transfer event sender and recipient, exact transferred amount, and confirmation depth. It does not trust a transaction hash alone as proof of payment.

## Usage

```js
import { createBaseUsdcPaymentReceiptVerifier } from "./index.mjs";

const verifier = createBaseUsdcPaymentReceiptVerifier({
  rpcUrl: process.env.BASE_RPC_URL,
  expectedChainId: 8453, // 84532 for Base Sepolia
  tokenAddress: process.env.USDC_TOKEN_ADDRESS,
});

const result = await verifier.verify({
  transactionHash: "0xYourTransactionHash",
  recipient: "0xRecipientAddress",
  sender: "0xExpectedPayerAddress", // optional
  amount: "1000000", // raw token base units; 1 USDC at 6 decimals
  minConfirmations: 5,
});

if (result.status !== "confirmed") {
  // Keep the order or agent task pending until your own payment policy is met.
}
console.log(result);
```

Supply the token contract address explicitly. This avoids silently trusting the wrong token contract or assuming the same test-token address across environments. Amounts are decimal integer strings in the token's smallest unit; the helper never uses floating-point arithmetic.

## Result statuses

- `pending`: no transaction receipt is available yet.
- `reverted`: the transaction receipt reports failure.
- `reorged`: the receipt's block hash no longer matches the canonical block at that height.
- `block_unavailable`: the provider cannot return the receipt's block.
- `payment_mismatch`: matching Transfer logs do not add up to the exact expected amount for the configured token, recipient, and optional sender.
- `confirming`: the payment matches but the requested confirmation depth has not been reached.
- `confirmed`: the payment matches the canonical receipt and meets the confirmation threshold.

## Tests

```bash
node --test examples/base-usdc-payment-receipt-verifier/index.test.mjs
```

Tests use mocked JSON-RPC responses and do not require a live Base endpoint.

## Safety and limitations

- Read-only RPC calls only: `eth_chainId`, `eth_getTransactionReceipt`, `eth_blockNumber`, and `eth_getBlockByNumber`.
- No wallet access, private keys, signing, or transaction broadcasting.
- Verifies standard ERC-20 `Transfer(address,address,uint256)` logs emitted by the configured token contract. It does not verify arbitrary payment protocols, internal transfers, or token-specific fee-on-transfer behavior.
- Confirmation depth is a caller-defined threshold, not a guarantee of irreversibility.
- Applications should apply their own idempotency, order matching, and fulfillment policy. Never fulfill solely because a transaction hash was supplied by a client.
