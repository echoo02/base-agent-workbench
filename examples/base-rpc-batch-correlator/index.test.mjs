import test from "node:test";
import assert from "node:assert/strict";
import { correlateRpcBatch } from "./index.mjs";

const requests = [
  { jsonrpc: "2.0", id: 1, method: "eth_blockNumber" },
  { jsonrpc: "2.0", id: "balance", method: "eth_getBalance", params: ["0xabc", "latest"] },
];

test("restores request order when batch responses arrive out of order", () => {
  const responses = [
    { jsonrpc: "2.0", id: "balance", result: "0x2a" },
    { jsonrpc: "2.0", id: 1, result: "0x123" },
  ];
  assert.deepEqual(correlateRpcBatch(requests, responses), [responses[1], responses[0]]);
});

test("preserves JSON-RPC error responses without treating them as transport failures", () => {
  const responses = [
    { jsonrpc: "2.0", id: 1, error: { code: -32000, message: "execution reverted" } },
    { jsonrpc: "2.0", id: "balance", result: "0x0" },
  ];
  assert.equal(correlateRpcBatch(requests, responses)[0].error.code, -32000);
});

test("supports a valid null result", () => {
  const responses = [
    { id: 1, result: null },
    { id: "balance", result: "0x0" },
  ];
  assert.equal(correlateRpcBatch(requests, responses)[0].result, null);
});

test("rejects duplicate request ids", () => {
  assert.throws(() => correlateRpcBatch([{ id: 1 }, { id: 1 }], []), /duplicate JSON-RPC request id/);
});

test("rejects duplicate, unknown, and missing response ids", () => {
  assert.throws(() => correlateRpcBatch(requests, [{ id: 1, result: "0x1" }, { id: 1, result: "0x2" }]), /duplicate JSON-RPC response id/);
  assert.throws(() => correlateRpcBatch(requests, [{ id: 1, result: "0x1" }, { id: "other", result: "0x2" }]), /unexpected JSON-RPC response id/);
  assert.throws(() => correlateRpcBatch(requests, [{ id: 1, result: "0x1" }]), /missing JSON-RPC batch responses/);
});

test("rejects invalid ids and malformed response envelopes", () => {
  assert.throws(() => correlateRpcBatch([{ id: 1.5 }], []), TypeError);
  assert.throws(() => correlateRpcBatch(requests, [{ id: 1 }]), /exactly one of result or error/);
  assert.throws(() => correlateRpcBatch(requests, [{ id: 1, result: "0x1", error: { code: 1, message: "bad" } }, { id: "balance", result: "0x0" }]), /exactly one of result or error/);
  assert.throws(() => correlateRpcBatch(requests, [{ id: 1, error: { code: "bad", message: "oops" } }, { id: "balance", result: "0x0" }]), /integer code and message/);
});

test("rejects invalid top-level inputs and response entries", () => {
  assert.throws(() => correlateRpcBatch([], []), TypeError);
  assert.throws(() => correlateRpcBatch(requests, {}), TypeError);
  assert.throws(() => correlateRpcBatch(requests, [null]), TypeError);
});
