# Base total transaction fee estimator

A dependency-free, read-only Node.js example that estimates the full fee components for a transaction on Base Mainnet or Base Sepolia.

It combines:

- **L2 execution fee:** `eth_estimateGas` multiplied by the latest block base fee plus `eth_maxPriorityFeePerGas`.
- **L1 data fee upper bound:** `GasPriceOracle.getL1FeeUpperBound(unsignedTxSizeBytes)`.
- **Operator fee:** `GasPriceOracle.getOperatorFee(estimatedGasUsed)`.

The GasPriceOracle predeploy is `0x420000000000000000000000000000000000000F`.

## Usage

```js
import { estimateBaseTotalFee } from './index.mjs';

const quote = await estimateBaseTotalFee({
  rpcUrl: process.env.BASE_RPC_URL,
  transaction: {
    from: '0xYourAddress',
    to: '0xRecipientAddress',
    value: '0x0',
    data: '0x',
  },
  // Approximate serialized unsigned transaction size, in bytes.
  unsignedTxSizeBytes: 120,
});

console.log(quote);
```

Run the offline mocked tests:

```bash
node --test examples/base-total-fee-estimator/index.test.mjs
```

## Important limitations

- The estimator only supports chain IDs `8453` (Base Mainnet) and `84532` (Base Sepolia).
- Supply a realistic unsigned serialized transaction size. The L1 value is an upper-bound estimate, not an exact fee for a final signed transaction.
- L2 fee pricing uses the latest observed base fee plus the current suggested priority fee. Inclusion-time prices can change.
- `eth_estimateGas` is a simulation estimate, not a guarantee that a transaction will succeed or be included.
- The example does not access wallets, private keys, sign transactions, grant approvals, or broadcast transactions.
- All wei values are returned as decimal strings to avoid JavaScript floating-point precision loss.
