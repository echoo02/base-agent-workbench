import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createPersistentSpendLedger } from "./index.mjs";

const HOUR = 60 * 60 * 1000;

function setup() {
  const directory = mkdtempSync(join(tmpdir(), "base-spend-ledger-"));
  const filePath = join(directory, "ledger.jsonl");
  let time = 10 * HOUR + 123;
  const create = () => createPersistentSpendLedger({
    filePath, limit: "10000000", windowMs: 24 * HOUR, now: () => time,
  });
  return { filePath, create, setTime: value => { time = value; }, cleanup: () => rmSync(directory, { recursive: true, force: true }) };
}

test("persists spend and idempotency across ledger instances", t => {
  const env = setup(); t.after(env.cleanup);
  let ledger = env.create();
  ledger.recordSpend({ agentId: "agent-a", amount: "2500000", idempotencyKey: "job-1" });
  ledger = env.create();
  const duplicate = ledger.recordSpend({ agentId: "agent-a", amount: "2500000", idempotencyKey: "job-1" });
  assert.equal(duplicate.duplicate, true);
  assert.equal(duplicate.spent, "2500000");
});

test("rejects a replayed key with a different amount after restart", t => {
  const env = setup(); t.after(env.cleanup);
  env.create().recordSpend({ agentId: "agent-a", amount: "400", idempotencyKey: "job-1" });
  assert.throws(() => env.create().recordSpend({ agentId: "agent-a", amount: "401", idempotencyKey: "job-1" }), /different amount/);
});

test("restores budget usage and rejects overspending", t => {
  const env = setup(); t.after(env.cleanup);
  env.create().recordSpend({ agentId: "agent-a", amount: "9000000", idempotencyKey: "job-1" });
  const result = env.create().recordSpend({ agentId: "agent-a", amount: "1000001", idempotencyKey: "job-2" });
  assert.equal(result.allowed, false);
  assert.equal(result.spent, "9000000");
});

test("keeps agent and time-window accounting isolated", t => {
  const env = setup(); t.after(env.cleanup);
  env.create().recordSpend({ agentId: "agent-a", amount: "8000000", idempotencyKey: "job-1" });
  assert.equal(env.create().snapshot("agent-b").spent, "0");
  env.setTime(34 * HOUR);
  assert.equal(env.create().snapshot("agent-a").spent, "0");
});

test("fails closed on malformed persisted records", t => {
  const env = setup(); t.after(env.cleanup);
  const { writeFileSync } = await import("node:fs");
  writeFileSync(env.filePath, '{"version":1,"broken":true}\n');
  assert.throws(() => env.create(), /Invalid ledger record/);
});

test("validates amount, identifiers, and configuration", t => {
  const env = setup(); t.after(env.cleanup);
  const ledger = env.create();
  assert.throws(() => ledger.recordSpend({ agentId: " ", amount: "1", idempotencyKey: "x" }));
  assert.throws(() => ledger.recordSpend({ agentId: "a", amount: "1.5", idempotencyKey: "x" }));
  assert.throws(() => createPersistentSpendLedger({ filePath: env.filePath, limit: "10", windowMs: 0 }));
});
