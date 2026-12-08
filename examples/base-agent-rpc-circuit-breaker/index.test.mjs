import test from "node:test";
import assert from "node:assert/strict";
import { CircuitOpenError, createCircuitBreaker } from "./index.mjs";

test("passes through successful task results", async () => {
  const breaker = createCircuitBreaker();
  assert.equal(await breaker.execute(async () => "block-123"), "block-123");
  assert.equal(breaker.getState().state, "closed");
});

test("opens after the configured consecutive failure threshold", async () => {
  const breaker = createCircuitBreaker({ failureThreshold: 2 });
  await assert.rejects(breaker.execute(async () => { throw new Error("rpc down"); }), /rpc down/);
  await assert.rejects(breaker.execute(async () => { throw new Error("rpc down"); }), /rpc down/);
  assert.equal(breaker.getState().state, "open");
  await assert.rejects(breaker.execute(async () => "should not run"), CircuitOpenError);
});

test("allows a single half-open probe after the cooldown", async () => {
  let time = 100;
  const breaker = createCircuitBreaker({
    failureThreshold: 1,
    resetTimeoutMs: 50,
    now: () => time,
  });
  await assert.rejects(breaker.execute(async () => { throw new Error("offline"); }), /offline/);
  time = 149;
  await assert.rejects(breaker.execute(async () => "blocked"), (error) => {
    assert.ok(error instanceof CircuitOpenError);
    assert.equal(error.retryAfterMs, 1);
    return true;
  });
  time = 150;
  assert.equal(await breaker.execute(async () => "recovered"), "recovered");
  assert.deepEqual(breaker.getState(), {
    state: "closed",
    failures: 0,
    failureThreshold: 1,
    openedAt: null,
    halfOpenInFlight: false,
  });
});

test("reopens when the half-open probe fails", async () => {
  let time = 0;
  const breaker = createCircuitBreaker({
    failureThreshold: 1,
    resetTimeoutMs: 10,
    now: () => time,
  });
  await assert.rejects(breaker.execute(async () => { throw new Error("first"); }), /first/);
  time = 10;
  await assert.rejects(breaker.execute(async () => { throw new Error("probe failed"); }), /probe failed/);
  assert.equal(breaker.getState().state, "open");
  assert.equal(breaker.getState().openedAt, 10);
});

test("does not allow overlapping half-open probes", async () => {
  let time = 0;
  const breaker = createCircuitBreaker({
    failureThreshold: 1,
    resetTimeoutMs: 5,
    now: () => time,
  });
  await assert.rejects(breaker.execute(async () => { throw new Error("offline"); }), /offline/);
  time = 5;

  let release;
  const pending = breaker.execute(() => new Promise((resolve) => { release = resolve; }));
  await new Promise((resolve) => setImmediate(resolve));
  await assert.rejects(breaker.execute(async () => "second probe"), CircuitOpenError);
  release("recovered");
  assert.equal(await pending, "recovered");
  assert.equal(breaker.getState().state, "closed");
});

test("validates options and task type", async () => {
  assert.throws(() => createCircuitBreaker({ failureThreshold: 0 }), /failureThreshold/);
  assert.throws(() => createCircuitBreaker({ resetTimeoutMs: -1 }), /resetTimeoutMs/);
  assert.throws(() => createCircuitBreaker({ now: 1 }), /now/);
  const breaker = createCircuitBreaker();
  await assert.rejects(breaker.execute(null), /task must be a function/);
});
