# Base EIP-1559 replacement fee calculator

A dependency-free Node.js helper for calculating suggested EIP-1559 fee fields when replacing a pending transaction on Base.

It independently bumps the original \`maxFeePerGas\` and \`maxPriorityFeePerGas\`, rounds required wei values up, enforces a minimum increment, and ensures the replacement max fee is not below its priority fee. Values use JavaScript \`BigInt\` and are returned as decimal strings and JSON-RPC hex quantities.

## Usage

\`\`\`js
import { calculateReplacementFees } from './index.mjs';

const replacement = calculateReplacementFees({
  maxFeePerGasWei: '1000000000',
  maxPriorityFeePerGasWei: '100000000',
  bumpPercent: 12.5, // optional; defaults to 12.5%
  minIncrementWei: 1n, // optional; defaults to 1 wei
});

console.log(replacement.maxFeePerGasHex);
console.log(replacement.maxPriorityFeePerGasHex);
\`\`\`

Use the returned hex values as the replacement transaction's \`maxFeePerGas\` and \`maxPriorityFeePerGas\`. Preserve the original transaction's nonce and intended payload when preparing a replacement.

## Tests

\`\`\`bash
node --test examples/base-eip1559-replacement-fees/index.test.mjs
\`\`\`

## Important limitations

- The default 12.5% bump is configurable and is not a universal Base or Ethereum acceptance rule.
- Mempool replacement policies vary across clients, RPC providers, and sequencers. A calculated bump does not guarantee acceptance or faster inclusion.
- The helper does not query pending transactions, estimate current network fees, connect to RPC, access a wallet, sign, or broadcast transactions.
- Supply original fee values in wei, not gwei.
- Callers remain responsible for preserving the nonce, chain ID, destination, calldata, value, and access list as appropriate.
