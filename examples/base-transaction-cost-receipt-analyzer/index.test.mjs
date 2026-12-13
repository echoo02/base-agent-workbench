import test from "node:test";
import assert from "node:assert/strict";
import { createBaseReceiptCostAnalyzer } from "./index.mjs";

const HASH = "0x" + "a".repeat(64);
const BASE_RECEIPT = {
  transactionHash: HASH,
  blockNumber: "0x10",
  blockHash: "0x" + "b".repeat(64),
  from: "0x" + "1".repeat(40),
  to: "0x" + "2".repeat(40),
  gasUsed: "0x5208",
  effectiveGasPrice: "0x3b9aca00",
  l1Fee: "0x2540be400",
  status: "0x1",
  type: "0x2",
};

function makeFetch(results) {
  const calls = [];
  const fetchImpl = async (_url, options) => {
    const request = JSON.parse(options.body);
    calls.push(request);
    const result = results[request.method];
    return {
      ok: true,
      status: 200,
      json: async () => ({ jsonrpc: "2.0", id: request.id, result }),
    };
  };
  return { fetchImpl, calls };
}

test("calculates execution fee and L1 data fee with BigInt precision", async () => {
  const { fetchImpl } = makeFetch({
    eth_chainId: "0x2105",
    eth_getTransactionReceipt: BASE_RECEIPT,
  });
  const analyzer = createBaseReceiptCostAnalyzer({
    rpcUrl: "https://rpc.example",
    expectedChainId: 8453,
    fetchImpl,
  });
  const result = await analyzer.analyze(HASH);
  assert.equal(result.status, "success");
  assert.equal(result.executionFeeWei, "21000000000000");
  assert.equal(result.l1DataFeeWei, "10000000000");
  assert.equal(result.knownTotalFeeWei, "21010000000000");
  assert.equal(result.feeComponentsComplete, true);
});

test("returns pending when the receipt is not available", async () => {
  const { fetchImpl } = makeFetch({ eth_chainId: "0x14a34", eth_getTransactionReceipt: null });
  const result = await createBaseReceiptCostAnalyzer({
    rpcUrl: "https://rpc.example", expectedChainId: 84532, fetchImpl,
  }).analyze(HASH);
  assert.equal(result.status, "pending");
  assert.equal(result.knownTotalFeeWei, null);
});

test("marks a missing L1 fee as incomplete instead of assuming zero", async () => {
  const receipt = { ...BASE_RECEIPT };
  delete receipt.l1Fee;
  const { fetchImpl } = makeFetch({ eth_chainId: "0x2105", eth_getTransactionReceipt: receipt });
  const result = await createBaseReceiptCostAnalyzer({
    rpcUrl: "https://rpc.example", expectedChainId: 8453, fetchImpl,
  }).analyze(HASH);
  assert.equal(result.executionFeeWei, "21000000000000");
  assert.equal(result.l1DataFeeWei, null);
  assert.equal(result.knownTotalFeeWei, null);
  assert.equal(result.feeComponentsComplete, false);
});

test("treats a Base deposit receipt as having zero L1 data fee when omitted", async () => {
  const receipt = { ...BASE_RECEIPT, type: "0x7e" };
  delete receipt.l1Fee;
  const { fetchImpl } = makeFetch({ eth_chainId: "0x2105", eth_getTransactionReceipt: receipt });
  const result = await createBaseReceiptCostAnalyzer({
    rpcUrl: "https://rpc.example", expectedChainId: 8453, fetchImpl,
  }).analyze(HASH);
  assert.equal(result.l1DataFeeWei, "0");
  assert.equal(result.knownTotalFeeWei, "21000000000000");
});

test("reports reverted transactions without hiding their fees", async () => {
  const { fetchImpl } = makeFetch({
    eth_chainId: "0x2105",
    eth_getTransactionReceipt: { ...BASE_RECEIPT, status: "0x0" },
  });
  const result = await createBaseReceiptCostAnalyzer({
    rpcUrl: "https://rpc.example", expectedChainId: 8453, fetchImpl,
  }).analyze(HASH);
  assert.equal(result.status, "reverted");
  assert.equal(result.knownTotalFeeWei, "21010000000000");
});

test("rejects a wrong chain before requesting a receipt", async () => {
  const { fetchImpl, calls } = makeFetch({ eth_chainId: "0x1", eth_getTransactionReceipt: BASE_RECEIPT });
  const analyzer = createBaseReceiptCostAnalyzer({
    rpcUrl: "https://rpc.example", expectedChainId: 8453, fetchImpl,
  });
  await assert.rejects(analyzer.analyze(HASH), /Wrong chain/);
  assert.equal(calls.length, 1);
});

test("rejects malformed transaction hashes and quantities", async () => {
  const analyzer = createBaseReceiptCostAnalyzer({
    rpcUrl: "https://rpc.example", expectedChainId: 8453,
    fetchImpl: makeFetch({ eth_chainId: "0x2105" }).fetchImpl,
  });
  await assert.rejects(analyzer.analyze("0x1234"), /transactionHash/);

  const { fetchImpl } = makeFetch({
    eth_chainId: "0x2105",
    eth_getTransactionReceipt: { ...BASE_RECEIPT, gasUsed: "21000" },
  });
  await assert.rejects(createBaseReceiptCostAnalyzer({
    rpcUrl: "https://rpc.example", expectedChainId: 8453, fetchImpl,
  }).analyze(HASH), /canonical hexadecimal/);
});

test("rejects an invalid receipt status", async () => {
  const { fetchImpl } = makeFetch({
    eth_chainId: "0x2105",
    eth_getTransactionReceipt: { ...BASE_RECEIPT, status: "0x2" },
  });
  await assert.rejects(createBaseReceiptCostAnalyzer({
    rpcUrl: "https://rpc.example", expectedChainId: 8453, fetchImpl,
  }).analyze(HASH), /receipt.status/);
});

test("validates constructor configuration", () => {
  assert.throws(() => createBaseReceiptCostAnalyzer({
    rpcUrl: "", expectedChainId: 8453,
  }), /rpcUrl/);
  assert.throws(() => createBaseReceiptCostAnalyzer({
    rpcUrl: "https://rpc.example", expectedChainId: 1,
  }), /expectedChainId/);
});
