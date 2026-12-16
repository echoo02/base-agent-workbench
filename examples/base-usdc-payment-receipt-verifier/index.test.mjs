import test from "node:test";
import assert from "node:assert/strict";
import { createBaseUsdcPaymentReceiptVerifier } from "./index.mjs";

const TOKEN = "0x" + "1".repeat(40);
const RECIPIENT = "0x" + "2".repeat(40);
const SENDER = "0x" + "3".repeat(40);
const TX_HASH = "0x" + "a".repeat(64);
const BLOCK_HASH = "0x" + "b".repeat(64);
const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const topicAddress = (address) => "0x" + "0".repeat(24) + address.slice(2);
const transferLog = ({ token = TOKEN, from = SENDER, to = RECIPIENT, amount = 2500000n } = {}) => ({
  address: token,
  topics: [TRANSFER_TOPIC, topicAddress(from), topicAddress(to)],
  data: "0x" + amount.toString(16).padStart(64, "0"),
});

function makeVerifier({ chainId = "0x2105", head = "0x20", receipt = undefined, block = undefined } = {}) {
  const calls = [];
  const fetchImpl = async (_url, options) => {
    const request = JSON.parse(options.body);
    calls.push(request);
    let result;
    if (request.method === "eth_chainId") result = chainId;
    else if (request.method === "eth_getTransactionReceipt") result = receipt === undefined ? {
      transactionHash: TX_HASH, status: "0x1",
      blockNumber: "0x10",
      blockHash: BLOCK_HASH,
      logs: [transferLog()],
    } : receipt;
    else if (request.method === "eth_blockNumber") result = head;
    else if (request.method === "eth_getBlockByNumber") result = block === undefined
      ? { number: request.params[0], hash: BLOCK_HASH }
      : block;
    return {
      ok: true,
      status: 200,
      json: async () => ({ jsonrpc: "2.0", id: request.id, result }),
    };
  };
  return {
    verifier: createBaseUsdcPaymentReceiptVerifier({
      rpcUrl: "https://rpc.example",
      expectedChainId: 8453,
      tokenAddress: TOKEN,
      fetchImpl,
    }),
    calls,
  };
}

const input = { transactionHash: TX_HASH, recipient: RECIPIENT, amount: "2500000", sender: SENDER, minConfirmations: 5 };

test("confirms the exact canonical ERC-20 payment after required depth", async () => {
  const { verifier, calls } = makeVerifier({ head: "0x20" });
  const result = await verifier.verify(input);
  assert.equal(result.status, "confirmed");
  assert.equal(result.paymentMatched, true);
  assert.equal(result.paidAmount, "2500000");
  assert.equal(result.confirmations, 17);
  assert.deepEqual(calls.map((call) => call.method), [
    "eth_chainId", "eth_getTransactionReceipt", "eth_blockNumber", "eth_getBlockByNumber",
  ]);
});

test("rejects a receipt returned for a different transaction hash", async () => {
  const { verifier } = makeVerifier({ receipt: {
    transactionHash: "0x" + "c".repeat(64),
    status: "0x1",
    blockNumber: "0x10",
    blockHash: BLOCK_HASH,
    logs: [transferLog()],
  } });
  await assert.rejects(verifier.verify(input), /transaction hash does not match/);
});

test("reports a transaction that has not been mined", async () => {
  const { verifier } = makeVerifier({ receipt: null });
  const result = await verifier.verify(input);
  assert.equal(result.status, "pending");
});

test("rejects a reverted transaction as a payment", async () => {
  const { verifier } = makeVerifier({ receipt: { transactionHash: TX_HASH, status: "0x0" } });
  const result = await verifier.verify(input);
  assert.equal(result.status, "reverted");
});

test("detects a receipt whose block hash is no longer canonical", async () => {
  const { verifier } = makeVerifier({
    block: { hash: "0x" + "c".repeat(64) },
  });
  const result = await verifier.verify(input);
  assert.equal(result.status, "reorged");
  assert.equal(result.canonical, false);
});

test("does not accept a transfer from a different token contract", async () => {
  const { verifier } = makeVerifier({ receipt: {
    transactionHash: TX_HASH, status: "0x1", blockNumber: "0x10", blockHash: BLOCK_HASH,
    logs: [transferLog({ token: "0x" + "4".repeat(40) })],
  } });
  const result = await verifier.verify(input);
  assert.equal(result.status, "payment_mismatch");
  assert.equal(result.paidAmount, "0");
});

test("does not accept the wrong recipient or sender", async () => {
  const { verifier } = makeVerifier({ receipt: {
    transactionHash: TX_HASH, status: "0x1", blockNumber: "0x10", blockHash: BLOCK_HASH,
    logs: [transferLog({ to: "0x" + "5".repeat(40) })],
  } });
  assert.equal((await verifier.verify(input)).status, "payment_mismatch");
});

test("sums matching transfer logs using exact integer arithmetic", async () => {
  const { verifier } = makeVerifier({ receipt: {
    transactionHash: TX_HASH, status: "0x1", blockNumber: "0x10", blockHash: BLOCK_HASH,
    logs: [transferLog({ amount: 1000000n }), transferLog({ amount: 1500000n })],
  } });
  const result = await verifier.verify(input);
  assert.equal(result.status, "confirmed");
  assert.equal(result.matchingTransfers, 2);
});

test("reports a payment mismatch when the transferred amount is too small", async () => {
  const { verifier } = makeVerifier({ receipt: {
    transactionHash: TX_HASH, status: "0x1", blockNumber: "0x10", blockHash: BLOCK_HASH,
    logs: [transferLog({ amount: 2499999n })],
  } });
  assert.equal((await verifier.verify(input)).status, "payment_mismatch");
});

test("rejects the wrong chain before requesting a receipt", async () => {
  const { verifier, calls } = makeVerifier({ chainId: "0x1" });
  await assert.rejects(verifier.verify(input), /Wrong chain/);
  assert.equal(calls.length, 1);
});

test("validates payment inputs and configuration", async () => {
  const { verifier } = makeVerifier();
  await assert.rejects(verifier.verify({ ...input, amount: "0" }), /amount/);
  await assert.rejects(verifier.verify({ ...input, recipient: "0x1234" }), /recipient/);
  await assert.rejects(verifier.verify({ ...input, transactionHash: "0x1234" }), /transactionHash/);
  await assert.rejects(verifier.verify({ ...input, minConfirmations: 0 }), /minConfirmations/);
  assert.throws(() => createBaseUsdcPaymentReceiptVerifier({
    rpcUrl: "https://rpc.example", expectedChainId: 1, tokenAddress: TOKEN,
  }), /expectedChainId/);
});

test("rejects malformed matching Transfer log data", async () => {
  const { verifier } = makeVerifier({ receipt: {
    transactionHash: TX_HASH, status: "0x1", blockNumber: "0x10", blockHash: BLOCK_HASH,
    logs: [{ ...transferLog(), data: "0x12" }],
  } });
  await assert.rejects(verifier.verify(input), /Transfer.data/);
});
