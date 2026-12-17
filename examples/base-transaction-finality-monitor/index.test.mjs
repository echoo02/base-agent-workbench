import test from "node:test";
import assert from "node:assert/strict";
import { createFinalityMonitor } from "./index.mjs";

const HASH = "0x" + "a".repeat(64);
const OTHER_HASH = "0x" + "b".repeat(64);
const TX = "0x" + "c".repeat(64);

function makeMonitor({ receipt = null, safe = "0x10", finalized = "0xf", latest = "0x12", canonicalHash = HASH, chainId = "0x2105", tagErrors = {} } = {}) {
  const fetchImpl = async (_url, options) => {
    const request = JSON.parse(options.body);
    let result;
    let error;
    if (request.method === "eth_chainId") result = chainId;
    else if (request.method === "eth_getTransactionReceipt") result = receipt;
    else if (request.method === "eth_blockNumber") result = latest;
    else if (request.method === "eth_getBlockByNumber") {
      const [tag] = request.params;
      if (tagErrors[tag]) error = { code: -32602, message: "unsupported block tag" };
      else if (tag === "safe") result = { number: safe, hash: HASH };
      else if (tag === "finalized") result = { number: finalized, hash: HASH };
      else result = { number: tag, hash: canonicalHash };
    }
    return { ok: true, status: 200, json: async () => ({ jsonrpc: "2.0", id: request.id, ...(error ? { error } : { result }) }) };
  };
  return createFinalityMonitor({ rpcUrl: "https://example.invalid", expectedChainId: 8453, fetchImpl });
}

function receiptAt(blockNumber = "0xf", blockHash = HASH) {
  return { blockNumber, blockHash, status: "0x1" };
}

test("reports a transaction with no receipt as pending", async () => {
  const result = await makeMonitor().inspectTransaction(TX);
  assert.equal(result.status, "pending");
  assert.equal(result.confirmations, 0);
  assert.equal(result.canonical, null);
});

test("reports included when the block is not yet safe", async () => {
  const result = await makeMonitor({ receipt: receiptAt(), safe: "0xe", finalized: "0xd" }).inspectTransaction(TX);
  assert.equal(result.status, "included");
  assert.equal(result.canonical, true);
  assert.equal(result.safe, false);
  assert.equal(result.finalized, false);
});

test("reports safe when the safe head includes the receipt block", async () => {
  const result = await makeMonitor({ receipt: receiptAt(), safe: "0xf", finalized: "0xe" }).inspectTransaction(TX);
  assert.equal(result.status, "safe");
  assert.equal(result.safe, true);
  assert.equal(result.finalized, false);
});

test("reports finalized when the finalized head includes the receipt block", async () => {
  const result = await makeMonitor({ receipt: receiptAt(), safe: "0x10", finalized: "0xf" }).inspectTransaction(TX);
  assert.equal(result.status, "finalized");
  assert.equal(result.finalized, true);
  assert.equal(result.transactionSucceeded, true);
  assert.equal(result.executionStatus, "succeeded");
});

test("keeps finality separate from reverted execution status", async () => {
  const result = await makeMonitor({
    receipt: { ...receiptAt(), status: "0x0" },
    safe: "0x10",
    finalized: "0xf",
  }).inspectTransaction(TX);
  assert.equal(result.status, "finalized");
  assert.equal(result.executionStatus, "reverted");
  assert.equal(result.transactionSucceeded, false);
  assert.equal(result.receiptStatus, "0x0");
});

test("rejects receipt status values outside the EIP-658 success domain", async () => {
  const monitor = makeMonitor({ receipt: { ...receiptAt(), status: "0x2" } });
  await assert.rejects(() => monitor.inspectTransaction(TX), /receipt.status/);
});

test("detects a receipt whose block hash is no longer canonical", async () => {
  const result = await makeMonitor({ receipt: receiptAt(), canonicalHash: OTHER_HASH }).inspectTransaction(TX);
  assert.equal(result.status, "reorged");
  assert.equal(result.canonical, false);
  assert.equal(result.safe, null);
});

test("returns unknown finality when the endpoint rejects safe and finalized tags", async () => {
  const result = await makeMonitor({ receipt: receiptAt(), tagErrors: { safe: true, finalized: true } }).inspectTransaction(TX);
  assert.equal(result.status, "included");
  assert.equal(result.safe, null);
  assert.equal(result.finalized, null);
  assert.equal(result.safeTagSupported, false);
});

test("calculates confirmations with integer arithmetic", async () => {
  const result = await makeMonitor({ receipt: receiptAt("0x10"), latest: "0x12" }).inspectTransaction(TX);
  assert.equal(result.confirmations, "3");
});

test("rejects an RPC endpoint on the wrong chain", async () => {
  await assert.rejects(() => makeMonitor({ chainId: "0xaa36a7" }).inspectTransaction(TX), /Wrong chain/);
});

test("rejects malformed transaction hashes", async () => {
  await assert.rejects(() => makeMonitor().inspectTransaction("0x1234"), /32-byte/);
});

test("validates Base chain configuration and timeout", () => {
  assert.throws(() => createFinalityMonitor({ rpcUrl: "https://rpc.example", expectedChainId: 1 }));
  assert.throws(() => createFinalityMonitor({ rpcUrl: "https://rpc.example", expectedChainId: 8453, timeoutMs: 0 }));
});

test("rejects mismatched JSON-RPC response IDs", async () => {
  const fetchImpl = async () => ({ ok: true, status: 200, json: async () => ({ jsonrpc: "2.0", id: 999, result: "0x2105" }) });
  const monitor = createFinalityMonitor({ rpcUrl: "https://rpc.example", expectedChainId: 8453, fetchImpl });
  await assert.rejects(() => monitor.inspectTransaction(TX), /response ID/);
});
