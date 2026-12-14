# Base Indexer Checkpoint Verifier

A dependency-free, read-only Node.js utility for checking whether a saved event-indexer checkpoint still matches the canonical Base block at that height.

It verifies the configured Base chain, reads the current head, fetches the checkpoint block by number, and compares its hash with the hash persisted by the indexer. It also reports the checkpoint's confirmation depth.

## Usage

```js
import { createBaseCheckpointVerifier } from "./index.mjs";

const verifier = createBaseCheckpointVerifier({
  rpcUrl: process.env.BASE_RPC_URL,
  expectedChainId: 8453, // 84532 for Base Sepolia
});

const result = await verifier.verify({
  blockNumber: "123456",
  blockHash: "0xYourPersistedBlockHash",
  minConfirmations: 10,
});

if (result.status === "reorged") {
  // Stop indexing and reconcile your own stored events from a known-good ancestor.
}
console.log(result);
```

## Result statuses

- `confirmed`: the stored hash matches the canonical block and the requested confirmation depth is met.
- `confirming`: the hash matches, but the requested confirmation depth has not yet been reached.
- `reorged`: the canonical block hash differs from the persisted checkpoint hash.
- `checkpoint_ahead`: the configured RPC head is lower than the checkpoint height.
- `block_unavailable`: the provider returned no block for the requested height.

Confirmation count includes the checkpoint block itself. For example, when the head equals the checkpoint height, the result reports one confirmation.

## Tests

```bash
node --test examples/base-indexer-checkpoint-verifier/index.test.mjs
```

## Safety and limitations

- Uses only `eth_chainId`, `eth_blockNumber`, and `eth_getBlockByNumber`.
- Does not access wallets or private keys, sign transactions, or broadcast transactions.
- Does not delete or rewind an indexer's database. The caller must choose a known-good ancestor and reconcile any derived records after a reorganization.
- A single checkpoint check does not prove that every earlier indexed block is canonical. Indexers should persist block hashes at suitable intervals and verify checkpoints according to their own recovery policy.
- Confirmation depth is a caller-defined threshold, not a protocol guarantee of irreversibility.
