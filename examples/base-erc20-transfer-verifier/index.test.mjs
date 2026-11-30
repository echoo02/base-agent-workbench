import test from "node:test";
import assert from "node:assert/strict";
import {
  TRANSFER_TOPIC,
  verifyBaseErc20Transfer,
} from "./index.mjs";

const token = "0x1111111111111111111111111111111111111111";
const from = "0x2222222222222222222222222222222222222222";
const to = "0x3333333333333333333333333333333333333333";
const txHash = `0x${"a".repeat(64)}`;
const amountRaw = "1250000";

function topic(address) {
  return `0x${"0".repeat(24)}${address.slice(2)}`;
}

function makeFetch({ chainId = "0x2105", receipt } = {}) {
  const calls = [];
  const fetchImpl = async (_url, options) => {
    const request = JSON.parse(options.body);
    calls.push(request);
    const result =
      request.method === "eth_chainId" ? chainId : receipt;
    return {
      ok: true,
      json: async () => ({
        jsonrpc: "2.0",
        id: request.id,
        result,
      }),
    };
  };
  fetchImpl.calls = calls;
  return fetchImpl;
}

function makeReceipt(logs = [], status = "0x1") {
  return {
    status,
    blockNumber: "0x100",
    logs,
  };
}

function makeTransferLog({
  address = token,
  sender = from,
  recipient = to,
  value = amountRaw,
} = {}) {
  return {
    address,
    topics: [TRANSFER_TOPIC, topic(sender), topic(recipient)],
    data: `0x${BigInt(value).toString(16).padStart(64, "0")}`,
  };
}

const baseArgs = {
  rpcUrl: "https://mainnet.base.org",
  chainId: 8453,
  txHash,
  tokenAddress: token,
  fromAddress: from,
  toAddress: to,
  amountRaw,
};

test("verifies an exact Transfer event on Base Mainnet", async () => {
  const fetchImpl = makeFetch({ receipt: makeReceipt([makeTransferLog()]) });
  const result = await verifyBaseErc20Transfer({ ...baseArgs, fetchImpl });

  assert.equal(result.mined, true);
  assert.equal(result.successful, true);
  assert.equal(result.transferVerified, true);
  assert.equal(result.matchingEvents, 1);
  assert.equal(result.blockNumber, "0x100");
  assert.deepEqual(fetchImpl.calls.map((call) => call.method), [
    "eth_chainId",
    "eth_getTransactionReceipt",
  ]);
});

test("matches addresses without case sensitivity", async () => {
  const log = makeTransferLog({
    address: token.toUpperCase().replace("0X", "0x"),
    sender: from.toUpperCase().replace("0X", "0x"),
    recipient: to.toUpperCase().replace("0X", "0x"),
  });
  const result = await verifyBaseErc20Transfer({
    ...baseArgs,
    fetchImpl: makeFetch({ receipt: makeReceipt([log]) }),
  });
  assert.equal(result.transferVerified, true);
});

test("does not verify a different amount", async () => {
  const result = await verifyBaseErc20Transfer({
    ...baseArgs,
    fetchImpl: makeFetch({
      receipt: makeReceipt([makeTransferLog({ value: "1250001" })]),
    }),
  });
  assert.equal(result.transferVerified, false);
  assert.equal(result.matchingEvents, 0);
});

test("does not verify a different sender, recipient, or token contract", async () => {
  const logs = [
    makeTransferLog({ sender: to }),
    makeTransferLog({ recipient: from }),
    makeTransferLog({ address: from }),
  ];
  const result = await verifyBaseErc20Transfer({
    ...baseArgs,
    fetchImpl: makeFetch({ receipt: makeReceipt(logs) }),
  });
  assert.equal(result.transferVerified, false);
});

test("returns a pending result when no receipt exists", async () => {
  const result = await verifyBaseErc20Transfer({
    ...baseArgs,
    fetchImpl: makeFetch({ receipt: null }),
  });
  assert.equal(result.mined, false);
  assert.equal(result.transferVerified, false);
});

test("does not verify a reverted transaction", async () => {
  const result = await verifyBaseErc20Transfer({
    ...baseArgs,
    fetchImpl: makeFetch({
      receipt: makeReceipt([makeTransferLog()], "0x0"),
    }),
  });
  assert.equal(result.successful, false);
  assert.equal(result.transferVerified, false);
});

test("rejects an RPC endpoint on the wrong chain", async () => {
  const fetchImpl = makeFetch({
    chainId: "0x1",
    receipt: makeReceipt([makeTransferLog()]),
  });
  await assert.rejects(
    verifyBaseErc20Transfer({ ...baseArgs, fetchImpl }),
    /Wrong network/,
  );
  assert.equal(fetchImpl.calls.length, 1);
});

test("rejects invalid token amounts before making RPC requests", async () => {
  const fetchImpl = makeFetch({ receipt: makeReceipt() });
  await assert.rejects(
    verifyBaseErc20Transfer({
      ...baseArgs,
      amountRaw: "1.25",
      fetchImpl,
    }),
    /amountRaw/,
  );
  assert.equal(fetchImpl.calls.length, 0);
});

test("rejects malformed transaction hashes", async () => {
  await assert.rejects(
    verifyBaseErc20Transfer({
      ...baseArgs,
      txHash: "0x1234",
      fetchImpl: makeFetch({ receipt: makeReceipt() }),
    }),
    /txHash/,
  );
});
