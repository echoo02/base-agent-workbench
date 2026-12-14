const BASE_CHAIN_IDS = new Set([8453, 84532]);
const HASH = /^0x[0-9a-f]{64}$/i;
const QUANTITY = /^0x(?:0|[1-9a-f][0-9a-f]*)$/i;
const DECIMAL = /^(0|[1-9][0-9]*)$/;

function parseQuantity(value, name) {
  if (typeof value !== "string" || !QUANTITY.test(value)) {
    throw new TypeError(name + " must be a canonical hexadecimal JSON-RPC quantity");
  }
  return BigInt(value);
}

function parseBlockNumber(value) {
  if (typeof value !== "string" || !DECIMAL.test(value)) {
    throw new TypeError("blockNumber must be a non-negative decimal integer string");
  }
  return BigInt(value);
}

/**
 * Verify a persisted Base event-indexer checkpoint against the canonical chain.
 * The helper is read-only and never changes the caller's stored cursor.
 */
export function createBaseCheckpointVerifier({
  rpcUrl,
  expectedChainId,
  fetchImpl = globalThis.fetch,
  timeoutMs = 10_000,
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

  let nextId = 0;
  async function rpc(method, params) {
    const id = ++nextId;
    const response = await fetchImpl(rpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response || typeof response.ok !== "boolean") {
      throw new Error("RPC transport returned an invalid response");
    }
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
    async verify({ blockNumber, blockHash, minConfirmations = 1 } = {}) {
      const checkpointNumber = parseBlockNumber(blockNumber);
      if (typeof blockHash !== "string" || !HASH.test(blockHash)) {
        throw new TypeError("blockHash must be a 32-byte 0x-prefixed hash");
      }
      if (!Number.isSafeInteger(minConfirmations) || minConfirmations < 1) {
        throw new TypeError("minConfirmations must be a positive safe integer");
      }

      const chainId = parseQuantity(await rpc("eth_chainId", []), "eth_chainId");
      if (chainId !== BigInt(expectedChainId)) {
        throw new Error("Wrong chain: expected " + expectedChainId + ", received " + chainId);
      }
      const head = parseQuantity(await rpc("eth_blockNumber", []), "eth_blockNumber");
      if (head < checkpointNumber) {
        return {
          status: "checkpoint_ahead",
          canonical: null,
          chainId: chainId.toString(),
          blockNumber: checkpointNumber.toString(),
          headBlockNumber: head.toString(),
          confirmations: 0,
          minConfirmations,
        };
      }

      const block = await rpc("eth_getBlockByNumber", ["0x" + checkpointNumber.toString(16), false]);
      if (block === null) {
        return {
          status: "block_unavailable",
          canonical: null,
          chainId: chainId.toString(),
          blockNumber: checkpointNumber.toString(),
          headBlockNumber: head.toString(),
          confirmations: 0,
          minConfirmations,
        };
      }
      if (!block || typeof block !== "object" || Array.isArray(block)) {
        throw new TypeError("eth_getBlockByNumber must return a block object or null");
      }
      if (typeof block.hash !== "string" || !HASH.test(block.hash)) {
        throw new TypeError("block.hash must be a 32-byte 0x-prefixed hash");
      }
      const returnedNumber = parseQuantity(block.number, "block.number");
      if (returnedNumber !== checkpointNumber) {
        throw new Error("RPC returned a block with a different block number");
      }

      const canonical = block.hash.toLowerCase() === blockHash.toLowerCase();
      const confirmationsBig = head - checkpointNumber + 1n;
      const confirmations = confirmationsBig > BigInt(Number.MAX_SAFE_INTEGER)
        ? Number.MAX_SAFE_INTEGER
        : Number(confirmationsBig);

      return {
        status: !canonical ? "reorged" : confirmations >= minConfirmations ? "confirmed" : "confirming",
        canonical,
        chainId: chainId.toString(),
        blockNumber: checkpointNumber.toString(),
        blockHash: block.hash.toLowerCase(),
        headBlockNumber: head.toString(),
        confirmations,
        minConfirmations,
      };
    },
  });
}
