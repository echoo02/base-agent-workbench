import test from "node:test";
import assert from "node:assert/strict";
import { readBaseTokenMetadata } from "./index.mjs";

const TOKEN = "0x1111111111111111111111111111111111111111";
const chainHex = "0x2105";
const word = (value) => BigInt(value).toString(16).padStart(64, "0");
const abiString = (value) => {
  const bytes = Buffer.from(value, "utf8");
  const data = bytes.toString("hex").padEnd(Math.ceil(bytes.length / 32) * 64, "0");
  return `0x${word(32)}${word(bytes.length)}${data}`;
};
const bytes32 = (value) => `0x${Buffer.from(value, "utf8").toString("hex").padEnd(64, "0")}`;

function mockFetch({ chain = chainHex, name = abiString("USD Coin"), symbol = abiString("USDC"), decimals = `0x${word(6)}`, failMethod } = {}) {
  return async (_url, options) => {
    const request = JSON.parse(options.body);
    if (request.method === "eth_chainId") {
      return { ok: true, json: async () => ({ jsonrpc: "2.0", id: request.id, result: chain }) };
    }
    if (failMethod === request.method) {
      return { ok: true, json: async () => ({ jsonrpc: "2.0", id: request.id, error: { code: -32000, message: "execution reverted" } }) };
    }
    const selector = request.params[0].data;
    const result = selector === "0x06fdde03" ? name : selector === "0x95d89b41" ? symbol : decimals;
    return { ok: true, json: async () => ({ jsonrpc: "2.0", id: request.id, result }) };
  };
}

test("reads standard ERC-20 metadata on Base Mainnet", async () => {
  const result = await readBaseTokenMetadata({ rpcUrl: "https://mainnet.base.org", chainId: 8453, tokenAddress: TOKEN, fetchImpl: mockFetch() });
  assert.deepEqual(result, { chainId: 8453, tokenAddress: TOKEN, name: "USD Coin", symbol: "USDC", decimals: 6 });
});

test("supports Base Sepolia", async () => {
  const result = await readBaseTokenMetadata({ rpcUrl: "https://sepolia.base.org", chainId: 84532, tokenAddress: TOKEN, fetchImpl: mockFetch({ chain: "0x14a34" }) });
  assert.equal(result.chainId, 84532);
});

test("decodes legacy bytes32 name and symbol", async () => {
  const result = await readBaseTokenMetadata({ rpcUrl: "https://mainnet.base.org", chainId: 8453, tokenAddress: TOKEN, fetchImpl: mockFetch({ name: bytes32("Wrapped Ether"), symbol: bytes32("WETH") }) });
  assert.equal(result.name, "Wrapped Ether");
  assert.equal(result.symbol, "WETH");
});

test("rejects a wrong RPC network before calling token methods", async () => {
  let calls = 0;
  const fetchImpl = async () => { calls++; return { ok: true, json: async () => ({ result: "0x1" }) }; };
  await assert.rejects(readBaseTokenMetadata({ rpcUrl: "https://rpc.example", chainId: 8453, tokenAddress: TOKEN, fetchImpl }), /Wrong network/);
  assert.equal(calls, 1);
});

test("rejects unsupported chain IDs and invalid addresses", async () => {
  await assert.rejects(readBaseTokenMetadata({ rpcUrl: "https://rpc.example", chainId: 1, tokenAddress: TOKEN }), /chainId/);
  await assert.rejects(readBaseTokenMetadata({ rpcUrl: "https://rpc.example", chainId: 8453, tokenAddress: "bad" }), /tokenAddress/);
});

test("rejects malformed dynamic string data", async () => {
  await assert.rejects(readBaseTokenMetadata({ rpcUrl: "https://mainnet.base.org", chainId: 8453, tokenAddress: TOKEN, fetchImpl: mockFetch({ name: "0x1234" }) }), /malformed ABI string/);
});

test("rejects decimals outside uint8 range", async () => {
  await assert.rejects(readBaseTokenMetadata({ rpcUrl: "https://mainnet.base.org", chainId: 8453, tokenAddress: TOKEN, fetchImpl: mockFetch({ decimals: `0x${word(256)}` }) }), /uint8 range/);
});

test("surfaces JSON-RPC execution errors", async () => {
  await assert.rejects(readBaseTokenMetadata({ rpcUrl: "https://mainnet.base.org", chainId: 8453, tokenAddress: TOKEN, fetchImpl: mockFetch({ failMethod: "eth_call" }) }), /execution reverted/);
});

test("rejects HTTP errors", async () => {
  const fetchImpl = async () => ({ ok: false, status: 503, statusText: "Unavailable" });
  await assert.rejects(readBaseTokenMetadata({ rpcUrl: "https://mainnet.base.org", chainId: 8453, tokenAddress: TOKEN, fetchImpl }), /HTTP error: 503/);
});
