import test from "node:test";
import assert from "node:assert/strict";
import { createRequestGovernor } from "./index.mjs";

function deferred() {
  let resolve;
  const promise = new Promise((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

test("validates concurrency and queue limits", () => {
  assert.throws(() => createRequestGovernor({ maxConcurrent: 0 }), TypeError);
  assert.throws(() => createRequestGovernor({ maxQueue: -1 }), TypeError);
  assert.throws(() => createRequestGovernor({ maxQueue: 1.5 }), TypeError);
});

test("never runs more than maxConcurrent tasks at once", async () => {
  const governor = createRequestGovernor({ maxConcurrent: 2, maxQueue: 2 });
  const gates = [deferred(), deferred(), deferred()];
  let active = 0;
  let peak = 0;

  const tasks = gates.map((gate, index) =>
    governor.schedule(async () => {
      active += 1;
      peak = Math.max(peak, active);
      await gate.promise;
      active -= 1;
      return index;
    }),
  );

  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(peak, 2);
  assert.deepEqual(governor.getStats(), {
    active: 2,
    queued: 1,
    maxConcurrent: 2,
    maxQueue: 2,
  });

  gates[0].resolve();
  gates[1].resolve();
  assert.deepEqual(await Promise.all(tasks), [0, 1, 2]);
  assert.equal(peak, 2);
  assert.deepEqual(governor.getStats(), {
    active: 0,
    queued: 0,
    maxConcurrent: 2,
    maxQueue: 2,
  });
});

test("rejects work when the waiting queue is full", async () => {
  const governor = createRequestGovernor({ maxConcurrent: 1, maxQueue: 1 });
  const gate = deferred();
  const first = governor.schedule(() => gate.promise);
  const second = governor.schedule(() => "second");

  await assert.rejects(
    governor.schedule(() => "third"),
    /queue is full/,
  );

  gate.resolve("first");
  assert.deepEqual(await Promise.all([first, second]), ["first", "second"]);
});

test("continues draining after a task throws or rejects", async () => {
  const governor = createRequestGovernor({ maxConcurrent: 1, maxQueue: 3 });

  const failed = governor.schedule(() => {
    throw new Error("sync failure");
  });
  const rejected = governor.schedule(() => Promise.reject(new Error("async failure")));
  const succeeding = governor.schedule(() => "ok");

  const results = await Promise.allSettled([failed, rejected, succeeding]);
  assert.equal(results[0].status, "rejected");
  assert.equal(results[1].status, "rejected");
  assert.deepEqual(results[2], { status: "fulfilled", value: "ok" });
  assert.equal(governor.getStats().active, 0);
});

test("rejects non-function tasks", async () => {
  const governor = createRequestGovernor();
  await assert.rejects(governor.schedule("not a function"), /task must be a function/);
});
