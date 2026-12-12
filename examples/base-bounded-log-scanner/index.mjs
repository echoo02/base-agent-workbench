const BASE_CHAIN_IDS = new Set([8453, 84532]);
const UINT = /^(0|[1-9][0-9]*)$/;
const HASH = /^0x[0-9a-f]{64}$/i;
const ADDRESS = /^0x[0-9a-f]{40}$/i;
const TOPIC = /^0x[0-9a-f]{64}$/i;

function parseBlock(value, name) {
  if (typeof value !== "string" || !UINT.test(value)) {
    throw new TypeError(name + " must be a non-negative decimal integer string");
  }
  return BigInt(value);
}

function normalizeAddress(value) {
  if (typeof value === "string" && ADDRESS.test(value)) return value.toLowerCase();
  throw new TypeError("address must be a 20-byte 0x-prefixed address");
}

function validateTopics(topics) {
  if (topics === undefined) return undefined;
  if (!Array.isArray(topics)) throw new TypeError("topics must be an array");
  return topics.map((topic, index) => {
    if (topic === null) return null;
    if (Array.isArray(topic)) {
      if (topic.length === 0) throw new TypeError("topic alternatives cannot be empty");
      return topic.map((value) => {
        if (typeof value !== "string" || !TOPIC.test(value)) {
          throw new TypeError("topic alternatives must be 32-byte hex strings");
        }
        return value.toLowerCase();
      });
    }
    if (typeof topic !== "string" || !TOPIC.test(topic)) {
      throw new TypeError("topic at index " + index + " must be a 32-byte hex string or null");
    }
    return topic.toLowerCase();
  });
}

function requireLog(log) {
  if (!log || typeof log !== "object" || Array.isArray(log)) {
    throw new TypeError("RPC returned an invalid log entry");
  }
  if (typeof log.blockNumber !== "string" || !/^0x(?:0|[1-9a-f][0-9a-f]*)$/i.test(log.blockNumber)) {
    throw new TypeError("log.blockNumber must be a JSON-RPC quantity");
  }
  if (typeof log.blockHash !== "string" || !HASH.test(log.blockHash)) {
    throw new TypeError("log.blockHash must be a 32-byte hash");
  }
  if (typeof log.transactionHash !== "string" || !HASH.test(log.transactionHash)) {
    throw new TypeError("log.transactionHash must be a 32-byte hash");
  }
  if (typeof log.logIndex !== "string" || !/^0x(?:0|[1-9a-f][0-9a-f]*)$/i.test(log.logIndex)) {
    throw new TypeError("log.logIndex must be a JSON-RPC quantity");
  }
  if (typeof log.address !== "string" || !ADDRESS.test(log.address)) {
    throw new TypeError("log.address must be a 20-byte address");
  }
  return {
    ...log,
    address: log.address.toLowerCase(),
    blockHash: log.blockHash.toLowerCase(),
    transactionHash: log.transactionHash.toLowerCase(),
    blockNumber: BigInt(log.blockNumber).toString(),
    logIndex: BigInt(log.logIndex).toString(),
  };
}

/**
 * Create a read-only, range-bounded event log scanner for Base.
 * Each RPC request covers at most maxBlockRange blocks.
 */
export function createBaseLogScanner({
  rpcUrl,
  expectedChainId,
  fetchImpl = globalThis.fetch,
  timeoutMs = 10_000,
  maxBlockRange = 2_000,
}) {
  if (typeof rpcUrl !== "string" || rpcUrl.trim() === "") {
    throw new TypeError("rpcUrl must be a non-empty string");
  }
  if (!Number.isSafeInteger(expectedChainId) || !BASE_CHAIN_IDS.has(expectedChainId)) {
    throw new TypeError("expectedChainId must be 8453 (Base Mainnet) or 84532 (Base Sepolia)");
  }
  if (typeof fetchImpl !== "function") throw new TypeError("fetchImpl must be a function");
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0) {
    throw new TypeError("timeoutMs must be a positive safe integer");
  }
  if (!Number.isSafeInteger(maxBlockRange) || maxBlockRange <= 0) {
    throw new TypeError("maxBlockRange must be a positive safe integer");
  }

  let nextId = 0;
  async function rpc(method, params) {
    const id = ++nextId;
    const response = await fetchImpl(rpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response || typeof response.ok !== "boolean") throw new Error("RPC transport returned an invalid response");
    if (!response.ok) throw new Error("RPC HTTP error: " + response.status);
    const payload = await response.json();
    if (!payload || typeof payload !== "object" || payload.id !== id) {
      throw new Error("RPC response ID does not match the request");
    }
    if (payload.error) {
      const error = new Error(payload.error.message || "JSON-RPC request failed");
      if (Number.isInteger(payload.error.code)) error.code = payload.error.code;
      throw error;
    }
    if (!("result" in payload)) throw new Error("RPC response is missing result");
    return payload.result;
  }

  return Object.freeze({
    async scan({ fromBlock, toBlock, address, topics } = {}) {
      const from = parseBlock(fromBlock, "fromBlock");
      const to = parseBlock(toBlock, "toBlock");
      if (to < from) throw new RangeError("toBlock must be greater than or equal to fromBlock");
      const normalizedAddress = address === undefined
        ? undefined
        : Array.isArray(address)
          ? address.map(normalizeAddress)
          : normalizeAddress(address);
      if (Array.isArray(normalizedAddress) && normalizedAddress.length === 0) {
        throw new TypeError("address array cannot be empty");
      }
      const normalizedTopics = validateTopics(topics);
      const chainId = await rpc("eth_chainId", []);
      if (typeof chainId !== "string" || !/^0x(?:0|[1-9a-f][0-9a-f]*)$/i.test(chainId)) {
        throw new TypeError("eth_chainId returned an invalid quantity");
      }
      const actualChainId = BigInt(chainId);
      if (actualChainId !== BigInt(expectedChainId)) {
        throw new Error("Wrong chain: expected " + expectedChainId + ", received " + actualChainId);
      }

      const logs = [];
      const seen = new Set();
      const ranges = [];
      for (let start = from; start <= to;) {
        const end = start + BigInt(maxBlockRange) - 1n > to
          ? to
          : start + BigInt(maxBlockRange) - 1n;
        ranges.push({ fromBlock: start.toString(), toBlock: end.toString() });
        const filter = {
          fromBlock: "0x" + start.toString(16),
          toBlock: "0x" + end.toString(16),
        };
        if (normalizedAddress !== undefined) filter.address = normalizedAddress;
        if (normalizedTopics !== undefined) filter.topics = normalizedTopics;
        const result = await rpc("eth_getLogs", [filter]);
        if (!Array.isArray(result)) throw new TypeError("eth_getLogs result must be an array");
        for (const rawLog of result) {
          const log = requireLog(rawLog);
          const key = log.blockHash + ":" + log.transactionHash + ":" + log.logIndex;
          if (!seen.has(key)) {
            seen.add(key);
            logs.push(log);
          }
        }
        start = end + 1n;
      }

      logs.sort((a, b) => {
        const blockDiff = BigInt(a.blockNumber) - BigInt(b.blockNumber);
        if (blockDiff !== 0n) return blockDiff < 0n ? -1 : 1;
        const indexDiff = BigInt(a.logIndex) - BigInt(b.logIndex);
        return indexDiff < 0n ? -1 : indexDiff > 0n ? 1 : 0;
      });

      return {
        chainId: actualChainId.toString(),
        fromBlock: from.toString(),
        toBlock: to.toString(),
        rangesQueried: ranges,
        logCount: logs.length,
        logs,
      };
    },
  });
}
