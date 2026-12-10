# Base Agent Spend Budget Guard

A dependency-free, process-local spending limit for autonomous agents that prepare payments on Base.

The guard tracks raw token units independently per agent and fixed time window. It uses `BigInt` internally, rejects requests that would exceed the configured cap, and supports idempotency keys so a retried job is not counted twice.

## Usage

```js
import { createSpendBudgetGuard } from "./index.mjs";

const dailyBudget = createSpendBudgetGuard({
  // Example: 5 USDC expressed in six-decimal raw units.
  limit: "5000000",
  windowMs: 24 * 60 * 60 * 1000,
});

const decision = dailyBudget.recordSpend({
  agentId: "invoice-agent",
  amount: "1250000",
  idempotencyKey: "invoice-2026-0042",
});

if (!decision.allowed) {
  throw new Error(`Agent budget exceeded; remaining: ${decision.remaining}`);
}

console.log(decision);
// { allowed, duplicate, limit, spent, remaining, windowStart, windowEndsAt }
```

## API

- `createSpendBudgetGuard({ limit, windowMs, now? })` creates a guard. `limit` is a positive decimal integer string in the token's smallest unit. `windowMs` is a positive safe integer. `now` is an optional clock function, useful for deterministic tests.
- `recordSpend({ agentId, amount, idempotencyKey })` records a proposed spend if it fits within that agent's current window. It returns `allowed: false` and `reason: "budget_exceeded"` when the cap would be crossed.
- Repeating the same agent and idempotency key with the same amount is a no-op. Reusing the key with a different amount throws.
- `snapshot(agentId)` returns the current window's limit, spend, remaining budget, and boundaries.

## Tests

```bash
node --test examples/base-agent-spend-budget-guard/index.test.mjs
```

## Important limitations

- This is an in-memory policy helper, not a payment processor or wallet.
- State is lost when the process restarts and is not shared across replicas. Production systems need durable, atomic storage and a concurrency-safe reservation mechanism.
- Call it before requesting payment authorization, and independently verify the token contract, recipient, chain, allowance, and payment result.
- It does not access private keys, sign transactions, approve tokens, or broadcast transactions.
- The example uses USDC's six-decimal unit only for illustration; configure limits in the smallest unit of the asset you actually use.
