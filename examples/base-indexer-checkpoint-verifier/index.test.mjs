import test from "node:test";
import assert from "node:assert/strict";
import { createBaseCheckpointVerifier } from "./index.mjs";

const HASH = "0x" + "a".repeat(64);
const OTHER_HASH = "0x" + "b".repeat(64);

function makeVerifier({ chainId = "0x2105", head = "0x20", block = undefined } = {}) {
  const calls = [];
  const fetchImpl = async (_url, options) => {
    const request = JSON.parse(options.body);
    calls.push(request);
    let result;
    if (request.method === "eth_chainId") result = chainId;
    else if (request.method === "eth_blockNumber") result = head;
    else if (request.method === "eth_getBlockByNumber") result = block === undefined ? {
      number: request.params[0], hash: HASH,
    } : block;
    return {
      ok: true,
      status: 200,
      json: async () => ({ jsonrpc: "2.0", id: request.id, result }),
    };
  };
  return {
    verifier: createBaseCheckpointVerifier({
      rpcUrl: "https://rpc.example",
      expectedChainId: 8453,
      fetchImpl,
    }),
    calls,
  };
}

test("confirms a canonical checkpoint after the required depth", async () => {
  const { verifier, calls } = makeVerifier({ head: "0x20" });
  const result = await verifier.verify({ blockNumber: "16", blockHash: HASH, minConfirmations: 5 });
  assert.equal(result.status, "confirmed");
  assert.equal(result.canonical, true);
  assert.equal(result.confirmations, 17);
  assert.deepEqual(calls.map((call) => call.method), [
    "eth_chainId", "eth_blockNumber", "eth_getBlockByNumber",
  ]);
});

test("reports a canonical checkpoint that has not reached confirmation depth", async () => {
  const { verifier } = makeVerifier({ head: "0x12" });
  const result = await verifier.verify({ blockNumber: "16", blockHash: HASH, minConfirmations: 5 });
  assert.equal(result.status, "confirming");
  assert.equal(result.confirmations, 3);
});

test("detects a checkpoint whose block hash changed after a reorganization", async () => {
  const { verifier } = makeVerifier({ block: { number: "0x10", hash: OTHER_HASH } });
  const result = await verifier.verify({ blockNumber: "16", blockHash: HASH });
  assert.equal(result.status, "reorged");
  assert.equal(result.canonical, false);
});

test("does not query a block when the checkpoint is ahead of the RPC head", async () => {
  const { verifier, calls } = makeVerifier({ head: "0xf" });
  const result = await verifier.verify({ blockNumber: "16", blockHash: HASH });
  assert.equal(result.status, "checkpoint_ahead");
  assert.equal(result.confirmations, 0);
  assert.equal(calls.some((call) => call.method === "eth_getBlockByNumber"), false);
});

test("reports a block unavailable from the RPC provider", async () => {
  const { verifier } = makeVerifier({ block: null });
  const result = await verifier.verify({ blockNumber: "16", blockHash: HASH });
  assert.equal(result.status, "block_unavailable");
  assert.equal(result.canonical, null);
});

test("rejects a wrong chain before reading the checkpoint block", async () => {
  const { verifier, calls } = makeVerifier({ chainId: "0x1" });
  await assert.rejects(verifier.verify({ blockNumber: "16", blockHash: HASH }), /Wrong chain/);
  assert.equal(calls.length, 1);
});

test("rejects malformed checkpoint values and confirmation depths", async () => {
  const { verifier } = makeVerifier();
  await assert.rejects(verifier.verify({ blockNumber: "-1", blockHash: HASH }), /blockNumber/);
  await assert.rejects(verifier.verify({ blockNumber: "16", blockHash: "0x1234" }), /blockHash/);
  await assert.rejects(verifier.verify({ blockNumber: "16", blockHash: HASH, minConfirmations: 0 }), /minConfirmations/);
});

test("rejects malformed RPC block data", async () => {
  const { verifier } = makeVerifier({ block: { number: "0x10", hash: "0x1234" } });
  await assert.rejects(verifier.verify({ blockNumber: "16", blockHash: HASH }), /block.hash/);
});

test("validates network and timeout configuration", () => {
  assert.throws(() => createBaseCheckpointVerifier({ rpcUrl: "", expectedChainId: 8453 }), /rpcUrl/);
  assert.throws(() => createBaseCheckpointVerifier({ rpcUrl: "https://rpc.example", expectedChainId: 1 }), /expectedChainId/);
  assert.throws(() => createBaseCheckpointVerifier({ rpcUrl: "https://rpc.example", expectedChainId: 8453, timeoutMs: 0 }), /timeoutMs/);
});
