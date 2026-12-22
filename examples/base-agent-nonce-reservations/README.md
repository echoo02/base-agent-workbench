# Base Agent Nonce Reservations

A dependency-free helper for coordinating pending transaction nonces across concurrent tasks in one Node.js agent process.

## Usage

```js
import { createNonceReservationManager } from "./index.mjs";

const manager = createNonceReservationManager({ leaseMs: 60_000 });

// Refresh this from eth_getTransactionCount(address, "pending").
manager.setPendingNonce({ address: "0x1111111111111111111111111111111111111111", pendingNonce: 12 });

const reservation = manager.reserve({ address: "0x1111111111111111111111111111111111111111", taskId: "swap-job-42" });
// Prepare and submit the transaction using reservation.nonce.
// After broadcast, mark it submitted with the actual transaction hash.
manager.markSubmitted({
  address: "0x1111111111111111111111111111111111111111",
  token: reservation.token,
  transactionHash: "0x" + "a".repeat(64),
});
```

## Behavior

- Requires the caller to initialize each account with its current pending nonce.
- Assigns distinct sequential nonces to active reservations for the same account.
- Returns the existing reservation when a task retries with the same task ID.
- Supports releasing unused reservations and expiring abandoned reservations after a lease.
- Marks broadcast transactions as submitted and advances the manager's local next nonce.
- Keeps accounts isolated and validates addresses, nonce values, and transaction hashes.

## Tests

Run `node --test examples/base-agent-nonce-reservations/index.test.mjs`.

## Safety and limitations

This is process-local coordination only. It is not persistent or distributed, and it cannot guarantee nonce uniqueness across multiple processes, machines, wallets, or external applications. Refresh the pending nonce from a trusted Base RPC provider and reconcile submitted transactions against receipts. A reservation is not a transaction, signature, or broadcast. The helper does not access private keys or send RPC requests.
