# Base Transaction Cost Receipt Analyzer

A dependency-free, read-only Node.js utility for calculating the fee components reported by a mined Base transaction receipt.

It verifies the RPC chain ID, reads \`eth_getTransactionReceipt\`, and calculates the L2 execution fee as \`gasUsed × effectiveGasPrice\`. It adds the receipt's \`l1Fee\` when available, using \`BigInt\` throughout.

## Usage

\`\`\`js
import { createBaseReceiptCostAnalyzer } from "./index.mjs";

const analyzer = createBaseReceiptCostAnalyzer({
  rpcUrl: process.env.BASE_RPC_URL,
  expectedChainId: 8453, // 84532 for Base Sepolia
});

const result = await analyzer.analyze("0xYourTransactionHash");
console.log(result);
\`\`\`

## Fee fields

- \`executionFeeWei\`: actual L2 execution fee, calculated from receipt gas used and effective gas price.
- \`l1DataFeeWei\`: Base receipt's \`l1Fee\`, or \`"0"\` for a deposit transaction (\`type: "0x7e"\`) when that field is omitted.
- \`knownTotalFeeWei\`: execution fee plus L1 data fee when both components are known. It is \`null\` when the L1 fee is missing for a non-deposit transaction.
- \`feeComponentsComplete\`: indicates whether the receipt supplied enough information for this known-component total.

This utility reports receipt-backed execution and L1 data fee components; it does not estimate fees or claim to include a separate operator fee if a provider exposes one outside these receipt fields. Convert wei to ETH only for display, and avoid JavaScript floating-point arithmetic for accounting.

## Result states

- \`pending\`: no receipt is available yet.
- \`success\`: receipt status is \`0x1\`.
- \`reverted\`: receipt status is \`0x0\`. Reverted transactions can still incur fees.

## Tests

\`\`\`bash
node --test examples/base-transaction-cost-receipt-analyzer/index.test.mjs
\`\`\`

## Safety and limitations

- Uses only \`eth_chainId\` and \`eth_getTransactionReceipt\`.
- Does not access wallets or private keys, sign transactions, approve tokens, or broadcast transactions.
- Requires a Base Mainnet (8453) or Base Sepolia (84532) RPC endpoint.
- Receipt extensions can vary by node/provider. Missing L1 fee data is surfaced as unknown, not silently treated as zero (except Base deposit receipts, which do not pay an L1 data fee on Base).
- This is a point-in-time receipt analysis, not a fee estimate for a transaction that has not been included.

## Reference

See the [Base network fee documentation](https://basehub.org/network/network-fees/) for the L2 execution and L1 data fee breakdown.
