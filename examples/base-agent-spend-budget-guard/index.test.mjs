import test from "node:test";
import assert from "node:assert/strict";
import { createSpendBudgetGuard } from "./index.mjs";

const HOUR = 60 * 60 * 1000;

function setup() {
  let time = 10 * HOUR + 123;
  const guard = createSpendBudgetGuard({
    limit: "10000000",
    windowMs: 24 * HOUR,
    now: () => time,
  });
  return { guard, setTime: (value) => { time = value; } };
}

test("records spend using exact integer arithmetic", () => {
  const { guard } = setup();
  const result = guard.recordSpend({
    agentId: "research-agent",
    amount: "2500001",
    idempotencyKey: "job-1",
  });
  assert.equal(result.allowed, true);
  assert.equal(result.spent, "2500001");
  assert.equal(result.remaining, "7499999");
});

test("rejects a spend that would exceed the configured budget", () => {
  const { guard } = setup();
  guard.recordSpend({ agentId: "agent-a", amount: "9000000", idempotencyKey: "a" });
  const result = guard.recordSpend({
    agentId: "agent-a",
    amount: "1000001",
    idempotencyKey: "b",
  });
  assert.equal(result.allowed, false);
  assert.equal(result.reason, "budget_exceeded");
  assert.equal(result.spent, "9000000");
});

test("keeps budgets isolated per agent", () => {
  const { guard } = setup();
  guard.recordSpend({ agentId: "agent-a", amount: "8000000", idempotencyKey: "a" });
  const result = guard.recordSpend({
    agentId: "agent-b",
    amount: "8000000",
    idempotencyKey: "a",
  });
  assert.equal(result.allowed, true);
  assert.equal(result.spent, "8000000");
});

test("treats a repeated idempotency key as a no-op", () => {
  const { guard } = setup();
  const input = { agentId: "agent-a", amount: "400", idempotencyKey: "request-1" };
  guard.recordSpend(input);
  const duplicate = guard.recordSpend(input);
  assert.equal(duplicate.allowed, true);
  assert.equal(duplicate.duplicate, true);
  assert.equal(duplicate.spent, "400");
});

test("rejects reuse of an idempotency key with a different amount", () => {
  const { guard } = setup();
  guard.recordSpend({ agentId: "agent-a", amount: "400", idempotencyKey: "request-1" });
  assert.throws(
    () => guard.recordSpend({
      agentId: "agent-a",
      amount: "401",
      idempotencyKey: "request-1",
    }),
    /different amount/,
  );
});

test("resets spend and idempotency records when the window changes", () => {
  const { guard, setTime } = setup();
  guard.recordSpend({ agentId: "agent-a", amount: "9000000", idempotencyKey: "same-key" });
  setTime(34 * HOUR);
  const result = guard.recordSpend({
    agentId: "agent-a",
    amount: "9000000",
    idempotencyKey: "same-key",
  });
  assert.equal(result.allowed, true);
  assert.equal(result.duplicate, false);
  assert.equal(result.spent, "9000000");
});

test("does not charge rejected requests against the budget", () => {
  const { guard } = setup();
  guard.recordSpend({ agentId: "agent-a", amount: "9000000", idempotencyKey: "a" });
  guard.recordSpend({ agentId: "agent-a", amount: "2000000", idempotencyKey: "b" });
  const result = guard.recordSpend({
    agentId: "agent-a",
    amount: "1000000",
    idempotencyKey: "c",
  });
  assert.equal(result.allowed, true);
  assert.equal(result.spent, "10000000");
});

test("validates raw amounts, identifiers, and window configuration", () => {
  assert.throws(() => createSpendBudgetGuard({ limit: "1.5", windowMs: HOUR }));
  assert.throws(() => createSpendBudgetGuard({ limit: "10", windowMs: 0 }));
  const { guard } = setup();
  assert.throws(() => guard.recordSpend({
    agentId: "agent-a",
    amount: "1e6",
    idempotencyKey: "bad",
  }));
  assert.throws(() => guard.recordSpend({
    agentId: " ",
    amount: "1",
    idempotencyKey: "bad",
  }));
});
