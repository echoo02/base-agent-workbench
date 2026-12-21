# Base Persistent Agent Spend Ledger

A dependency-free, file-backed spend ledger for Node.js agents that make payments on Base.

## Usage

```js
import { createPersistentSpendLedger } from "./index.mjs";

const ledger = createPersistentSpendLedger({
  filePath: "./data/agent-spend.jsonl",
  limit: "10000000", // raw token units, e.g. 10 USDC with 6 decimals
  windowMs: 24 * 60 * 60 * 1000,
});

const decision = ledger.recordSpend({
  agentId: "research-agent",
  amount: "2500000",
  idempotencyKey: "inference-job-2026-001",
});

if (!decision.allowed) {
  throw new Error("Agent spend budget exceeded");
}
```

## Behavior

- Stores successful spend records as newline-delimited JSON and reloads them when a new ledger instance is created.
- Uses integer `BigInt` arithmetic; amounts are raw token units encoded as decimal strings.
- Enforces a per-agent, fixed-duration window budget.
- Makes repeated idempotency keys no-ops when the amount matches; rejects reuse with a different amount.
- Appends each accepted record synchronously before updating in-memory totals.
- Fails closed if persisted records are malformed, duplicated, conflicting, or exceed the configured budget.
- Rejected spends are not written to the ledger.

## Run tests

```bash
node --test examples/base-persistent-spend-ledger/index.test.mjs
```

## Scope and operational limits

This is a local accounting guard, not a payment processor or proof of onchain settlement. Call it only after your application has independently established the amount to account for, and reconcile it against verified payment receipts.

The append-only file is intended for a single Node.js process on a local filesystem. It does not provide cross-process locking, distributed coordination, encryption, tamper evidence, automatic pruning, or recovery from storage-device failure. Protect the file with appropriate filesystem permissions and backups. Do not share it between concurrent processes or machines.
