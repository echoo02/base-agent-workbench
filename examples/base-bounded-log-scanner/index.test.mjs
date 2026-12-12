import test from "node:test";
import assert from "node:assert/strict";
import { createBaseLogScanner } from "./index.mjs";

const ADDRESS = "0x" + "1".repeat(40);
const HASH = "0x" + "a".repeat(64);
const TX = "0x" + "b".repeat(64);
const TOPIC = "0x" + "c".repeat(64);

function makeScanner({ logsByRange = {}, chainId = "0x2105", duplicate = false } = {}) {
  const calls = [];
  const fetchImpl = async (_url, options) => {
    const request = JSON.parse(options.body);
    calls.push(request);
    let result;
    if (request.method === "eth_chainId") result = chainId;
    else if (request.method === "eth_getLogs") {
      const key = request.params[0].fromBlock + "-" + request.params[0].toBlock;
      result = logsByRange[key] ?? [];
      if (duplicate && key === "0x0-0x1") result = [...result, ...result];
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ jsonrpc: "2.0", id: request.id, result }),
    };
  };
  return {
    scanner: createBaseLogScanner({
      rpcUrl: "https://rpc.example",
      expectedChainId: 8453,
      fetchImpl,
      maxBlockRange: 2,
    }),
    calls,
  };
}

function log(blockNumber, logIndex = "0x0") {
  return {
    address: ADDRESS,
    blockNumber,
    blockHash: HASH,
    transactionHash: TX,
    logIndex,
    data: "0x",
    topics: [TOPIC],
  };
}

test("splits a requested range into bounded RPC queries", async () => {
  const { scanner, calls } = makeScanner();
  const result = await scanner.scan({ fromBlock: "0", toBlock: "5" });
  const filters = calls.filter((call) => call.method === "eth_getLogs").map((call) => call.params[0]);
  assert.deepEqual(filters.map((filter) => [filter.fromBlock, filter.toBlock]), [
    ["0x0", "0x1"], ["0x2", "0x3"], ["0x4", "0x5"],
  ]);
  assert.equal(result.rangesQueried.length, 3);
});

test("normalizes, sorts, and deduplicates returned logs", async () => {
  const entries = [log("0x2", "0x2"), log("0x1", "0x1")];
  const { scanner } = makeScanner({
    logsByRange: { "0x0-0x1": [entries[1]], "0x2-0x3": [entries[0]] },
  });
  const result = await scanner.scan({ fromBlock: "0", toBlock: "3" });
  assert.equal(result.logCount, 2);
  assert.deepEqual(result.logs.map((entry) => entry.blockNumber), ["1", "2"]);
  assert.equal(result.logs[0].address, ADDRESS.toLowerCase());
});

test("deduplicates duplicate log entries within a response", async () => {
  const { scanner } = makeScanner({
    logsByRange: { "0x0-0x1": [log("0x1")] },
    duplicate: true,
  });
  const result = await scanner.scan({ fromBlock: "0", toBlock: "1" });
  assert.equal(result.logCount, 1);
});

test("passes address and topic filters to eth_getLogs", async () => {
  const { scanner, calls } = makeScanner();
  await scanner.scan({ fromBlock: "0", toBlock: "0", address: ADDRESS, topics: [TOPIC, null] });
  const filter = calls.find((call) => call.method === "eth_getLogs").params[0];
  assert.equal(filter.address, ADDRESS.toLowerCase());
  assert.deepEqual(filter.topics, [TOPIC, null]);
});

test("rejects a wrong chain", async () => {
  const { scanner } = makeScanner({ chainId: "0x14a34" });
  await assert.rejects(() => scanner.scan({ fromBlock: "0", toBlock: "1" }), /Wrong chain/);
});

test("rejects invalid ranges and filters", async () => {
  const { scanner } = makeScanner();
  await assert.rejects(() => scanner.scan({ fromBlock: "-1", toBlock: "1" }), /fromBlock/);
  await assert.rejects(() => scanner.scan({ fromBlock: "2", toBlock: "1" }), /toBlock/);
  await assert.rejects(() => scanner.scan({ fromBlock: "0", toBlock: "1", address: "0x1234" }), /address/);
  await assert.rejects(() => scanner.scan({ fromBlock: "0", toBlock: "1", topics: ["0x1234"] }), /topic/);
});

test("rejects malformed RPC log entries", async () => {
  const { scanner } = makeScanner({ logsByRange: { "0x0-0x1": [{ blockNumber: "0x1" }] } });
  await assert.rejects(() => scanner.scan({ fromBlock: "0", toBlock: "1" }), /blockHash/);
});

test("validates Base network and range configuration", () => {
  assert.throws(() => createBaseLogScanner({ rpcUrl: "https://rpc.example", expectedChainId: 1 }));
  assert.throws(() => createBaseLogScanner({ rpcUrl: "https://rpc.example", expectedChainId: 8453, maxBlockRange: 0 }));
});
