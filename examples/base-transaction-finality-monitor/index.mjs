const TX_HASH = /^0x[0-9a-f]{64}$/i;
const QUANTITY = /^0x(?:0|[1-9a-f][0-9a-f]*)$/i;
const BASE_CHAIN_IDS = new Set([8453, 84532]);

function parseQuantity(value, name) {
  if (typeof value !== "string" || !QUANTITY.test(value)) {
    throw new TypeError(name + " must be a canonical hexadecimal JSON-RPC quantity");
  }
  return BigInt(value);
}

function requireBlock(value, name) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError(name + " must be a block object");
  }
  if (typeof value.hash !== "string" || !TX_HASH.test(value.hash)) {
    throw new TypeError(name + ".hash must be a 32-byte 0x-prefixed hash");
  }
  return {
    number: parseQuantity(value.number, name + ".number"),
    hash: value.hash.toLowerCase(),
  };
}

/**
 * Create a read-only Base transaction finality monitor.
 * Checks chain identity, receipt inclusion, canonical block hash, and
 * provider support for the standard safe/finalized block tags.
 */
export function createFinalityMonitor({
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

  async function readFinalityHead(tag) {
    try {
      const block = await rpc("eth_getBlockByNumber", [tag, false]);
      if (block === null) {
        return { supported: false, number: null, reason: tag + " block tag returned null" };
      }
      return { supported: true, number: requireBlock(block, tag + " block").number, reason: null };
    } catch (error) {
      if (Number.isInteger(error.code)) {
        return { supported: false, number: null, reason: error.message };
      }
      throw error;
    }
  }

  return Object.freeze({
    async inspectTransaction(transactionHash) {
      if (typeof transactionHash !== "string" || !TX_HASH.test(transactionHash)) {
        throw new TypeError("transactionHash must be a 32-byte 0x-prefixed hash");
      }

      const chainId = parseQuantity(await rpc("eth_chainId", []), "eth_chainId");
      if (chainId !== BigInt(expectedChainId)) {
        throw new Error("Wrong chain: expected " + expectedChainId + ", received " + chainId);
      }

      const receipt = await rpc("eth_getTransactionReceipt", [transactionHash]);
      if (receipt === null) {
        return {
          status: "pending", transactionHash, chainId: chainId.toString(),
          blockNumber: null, confirmations: 0, canonical: null,
          safe: null, finalized: null, safeTagSupported: null,
          finalizedTagSupported: null, receiptStatus: null,
          executionStatus: null, transactionSucceeded: null,
        };
      }
      if (!receipt || typeof receipt !== "object" || Array.isArray(receipt)) {
        throw new TypeError("transaction receipt must be an object or null");
      }
      const receiptStatus = parseQuantity(receipt.status, "receipt.status");
      if (receiptStatus !== 0n && receiptStatus !== 1n) {
        throw new TypeError("receipt.status must be 0x0 (reverted) or 0x1 (succeeded)");
      }
      const receiptBlock = parseQuantity(receipt.blockNumber, "receipt.blockNumber");
      if (typeof receipt.blockHash !== "string" || !TX_HASH.test(receipt.blockHash)) {
        throw new TypeError("receipt.blockHash must be a 32-byte 0x-prefixed hash");
      }

      const [latestRaw, safeHead, finalizedHead, canonicalRaw] = await Promise.all([
        rpc("eth_blockNumber", []),
        readFinalityHead("safe"),
        readFinalityHead("finalized"),
        rpc("eth_getBlockByNumber", [receipt.blockNumber, false]),
      ]);
      const latest = parseQuantity(latestRaw, "eth_blockNumber");
      const canonicalBlock = canonicalRaw === null ? null : requireBlock(canonicalRaw, "canonical block");
      const canonical = canonicalBlock === null ? null : canonicalBlock.hash === receipt.blockHash.toLowerCase();
      const safe = canonical === true && safeHead.supported ? safeHead.number >= receiptBlock : null;
      const finalized = canonical === true && finalizedHead.supported ? finalizedHead.number >= receiptBlock : null;
      const confirmations = latest >= receiptBlock ? latest - receiptBlock + 1n : 0n;

      let status = "included";
      if (canonical === false) status = "reorged";
      else if (finalized === true) status = "finalized";
      else if (safe === true) status = "safe";

      return {
        status, transactionHash, chainId: chainId.toString(),
        blockNumber: receiptBlock.toString(), confirmations: confirmations.toString(),
        canonical, safe, finalized,
        safeTagSupported: safeHead.supported,
        finalizedTagSupported: finalizedHead.supported,
        safeTagError: safeHead.reason,
        finalizedTagError: finalizedHead.reason,
        receiptStatus: "0x" + receiptStatus.toString(16),
        executionStatus: receiptStatus === 1n ? "succeeded" : "reverted",
        transactionSucceeded: receiptStatus === 1n,
      };
    },
  });
}
