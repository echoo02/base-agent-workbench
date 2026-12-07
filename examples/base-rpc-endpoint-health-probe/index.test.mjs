import test from "node:test";
import assert from "node:assert/strict";
import { findHealthyBaseRpc, probeBaseRpc } from "./index.mjs";

function makeFetch({ chainId = "0x2105", blockNumber = "0x123", errorMethod, httpFailure = false, delay = 0, wrongId = false } = {}) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    const request = JSON.parse(options.body);
    calls.push({ url, method: request.method });
    if (delay) await new Promise((resolve, reject) => {
      const timer = setTimeout(resolve, delay);
      options.signal.addEventListener("abort", () => {
        clearTimeout(timer);
        const error = new Error("aborted");
        error.name = "AbortError";
        reject(error);
      }, { once: true });
    });
    if (httpFailure) return { ok: false, status: 503 };
    if (request.method === errorMethod) return {
      ok: true, json: async () => ({ jsonrpc: "2.0", id: request.id, error: { code: -32000, message: "provider unavailable" } }),
    };
    const result = request.method === "eth_chainId" ? chainId : blockNumber;
    return { ok: true, json: async () => ({
      jsonrpc: "2.0", id: wrongId ? request.id + 1 : request.id, result,
    }) };
  };
  return { fetchImpl, calls };
}

test("reports healthy Base Mainnet endpoint", async () => {
  const { fetchImpl, calls } = makeFetch();
  const result = await probeBaseRpc({ rpcUrl: "https://rpc.example", fetchImpl });
  assert.equal(result.healthy, true);
  assert.equal(result.chainId, "8453");
  assert.equal(result.blockNumber, "291");
  assert.equal(result.error, null);
  assert.deepEqual(calls.map(x => x.method), ["eth_chainId", "eth_blockNumber"]);
});

test("supports Base Sepolia when requested", async () => {
  const { fetchImpl } = makeFetch({ chainId: "0x14a34" });
  const result = await probeBaseRpc({ rpcUrl: "https://sepolia.example", expectedChainId: 84532, fetchImpl });
  assert.equal(result.healthy, true);
  assert.equal(result.chainId, "84532");
});

test("wrong network is unhealthy and skips block query", async () => {
  const { fetchImpl, calls } = makeFetch({ chainId: "0x1" });
  const result = await probeBaseRpc({ rpcUrl: "https://rpc.example", fetchImpl });
  assert.equal(result.healthy, false);
  assert.match(result.error, /Wrong network/);
  assert.deepEqual(calls.map(x => x.method), ["eth_chainId"]);
});

test("reports JSON-RPC and HTTP errors", async () => {
  const rpcError = await probeBaseRpc({ rpcUrl: "https://rpc.example", fetchImpl: makeFetch({ errorMethod: "eth_chainId" }).fetchImpl });
  assert.equal(rpcError.healthy, false);
  assert.match(rpcError.error, /provider unavailable/);
  const httpError = await probeBaseRpc({ rpcUrl: "https://rpc.example", fetchImpl: makeFetch({ httpFailure: true }).fetchImpl });
  assert.equal(httpError.healthy, false);
  assert.match(httpError.error, /HTTP request failed/);
});

test("rejects malformed response IDs and quantities", async () => {
  const invalidId = await probeBaseRpc({ rpcUrl: "https://rpc.example", fetchImpl: makeFetch({ wrongId: true }).fetchImpl });
  assert.match(invalidId.error, /invalid JSON-RPC response/);
  const invalidQuantity = await probeBaseRpc({ rpcUrl: "https://rpc.example", fetchImpl: makeFetch({ blockNumber: "latest" }).fetchImpl });
  assert.match(invalidQuantity.error, /invalid block number/);
});

test("times out stalled RPC requests", async () => {
  const result = await probeBaseRpc({ rpcUrl: "https://rpc.example", timeoutMs: 5, fetchImpl: makeFetch({ delay: 50 }).fetchImpl });
  assert.equal(result.healthy, false);
  assert.match(result.error, /timed out/);
});

test("selects the first healthy endpoint in order", async () => {
  const chains = new Map([["https://wrong.example", "0x1"], ["https://base.example", "0x2105"]]);
  const fetchImpl = async (url, options) => {
    const request = JSON.parse(options.body);
    const result = request.method === "eth_chainId" ? chains.get(url) : "0x456";
    return { ok: true, json: async () => ({ jsonrpc: "2.0", id: request.id, result }) };
  };
  const result = await findHealthyBaseRpc({ rpcUrls: ["https://wrong.example", "https://base.example", "https://unused.example"], fetchImpl });
  assert.equal(result.selectedRpcUrl, "https://base.example");
  assert.equal(result.selectedIndex, 1);
  assert.equal(result.probes.length, 2);
});

test("returns no selection when all endpoints are unhealthy", async () => {
  const { fetchImpl } = makeFetch({ chainId: "0x1" });
  const result = await findHealthyBaseRpc({ rpcUrls: ["https://one.example", "https://two.example"], fetchImpl });
  assert.equal(result.selectedRpcUrl, null);
  assert.equal(result.selectedIndex, -1);
  assert.equal(result.probes.length, 2);
});

test("validates URL, chain, timeout, and endpoint list", async () => {
  await assert.rejects(probeBaseRpc({ rpcUrl: "file:///tmp/rpc" }), /HTTP or HTTPS/);
  await assert.rejects(probeBaseRpc({ rpcUrl: "https://rpc.example", expectedChainId: 1 }), /expectedChainId/);
  await assert.rejects(probeBaseRpc({ rpcUrl: "https://rpc.example", timeoutMs: 0 }), /timeoutMs/);
  await assert.rejects(findHealthyBaseRpc({ rpcUrls: [] }), /non-empty array/);
});

test("does not expose credential-bearing endpoint URLs in probe results", async () => {
  const { fetchImpl } = makeFetch({ chainId: "0x1" });
  const result = await probeBaseRpc({ rpcUrl: "https://user:secret@rpc.example/key", fetchImpl });
  assert.equal(JSON.stringify(result).includes("secret"), false);
  assert.equal(JSON.stringify(result).includes("rpc.example"), false);
});
