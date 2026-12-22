import test from "node:test";
import assert from "node:assert/strict";
import { createNonceReservationManager } from "./index.mjs";

const A = "0x1111111111111111111111111111111111111111";
const TX = "0x" + "a".repeat(64);

test("reserves distinct sequential nonces for concurrent tasks", () => {
  const manager = createNonceReservationManager();
  manager.setPendingNonce({ address: A, pendingNonce: 12 });
  const first = manager.reserve({ address: A, taskId: "task-a" });
  const second = manager.reserve({ address: A, taskId: "task-b" });
  assert.equal(first.nonce, 12);
  assert.equal(second.nonce, 13);
});

test("retries for the same task return the existing active reservation", () => {
  const manager = createNonceReservationManager();
  manager.setPendingNonce({ address: A, pendingNonce: 4 });
  const first = manager.reserve({ address: A, taskId: "task-a" });
  const retry = manager.reserve({ address: A, taskId: "task-a" });
  assert.equal(retry.token, first.token);
  assert.equal(retry.duplicate, true);
});

test("submission advances the next nonce and is idempotent for the same hash", () => {
  const manager = createNonceReservationManager();
  manager.setPendingNonce({ address: A, pendingNonce: 7 });
  const reservation = manager.reserve({ address: A, taskId: "task-a" });
  const submitted = manager.markSubmitted({ address: A, token: reservation.token, transactionHash: TX });
  assert.equal(submitted.status, "submitted");
  assert.equal(manager.snapshot(A).nextNonce, 8);
  assert.equal(manager.markSubmitted({ address: A, token: reservation.token, transactionHash: TX }).duplicate, true);
});

test("releases an unused reservation so its nonce can be reused", () => {
  const manager = createNonceReservationManager();
  manager.setPendingNonce({ address: A, pendingNonce: 2 });
  const reservation = manager.reserve({ address: A, taskId: "task-a" });
  assert.equal(manager.release({ address: A, token: reservation.token }).released, true);
  assert.equal(manager.reserve({ address: A, taskId: "task-b" }).nonce, 2);
});

test("expires abandoned reservations and reuses their nonce", () => {
  let time = 100;
  const manager = createNonceReservationManager({ leaseMs: 50, now: () => time });
  manager.setPendingNonce({ address: A, pendingNonce: 9 });
  manager.reserve({ address: A, taskId: "abandoned" });
  time = 151;
  assert.equal(manager.reserve({ address: A, taskId: "replacement" }).nonce, 9);
});

test("isolates accounts and rejects invalid inputs", () => {
  const manager = createNonceReservationManager();
  manager.setPendingNonce({ address: A, pendingNonce: 3 });
  const other = "0x2222222222222222222222222222222222222222";
  assert.throws(() => manager.reserve({ address: other, taskId: "x" }), /initialized/);
  assert.throws(() => manager.setPendingNonce({ address: A, pendingNonce: -1 }));
  assert.throws(() => manager.reserve({ address: "bad", taskId: "x" }));
});
