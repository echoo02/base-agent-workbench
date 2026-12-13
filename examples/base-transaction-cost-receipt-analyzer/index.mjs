const TX_HASH = /^0x[0-9a-f]{64}$/i;
const QUANTITY = /^0x(?:0|[1-9a-f][0-9a-f]*)$/i;
const BASE_CHAIN_IDS = new Set([8453, 84532]);

function parseQuantity(value, name) {
  if (typeof value !== "string" || !QUANTITY.test(value)) {
    throw new TypeError(name + " must be a canonical hexadecimal JSON-RPC quantity");
  }
  return BigInt(value);
}

/**
 * Create a read-only analyzer for actual fees reported by Base transaction receipts.
 * It reports L2 execution cost and the receipt's L1 data fee without floating-point math.
 */
export function createBaseReceiptCostAnalyzer({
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
    async analyze(transactionHash) {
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
          status: "pending",
          transactionHash,
          chainId: chainId.toString(),
          executionFeeWei: null,
          l1DataFeeWei: null,
          knownTotalFeeWei: null,
          feeComponentsComplete: false,
        };
      }
      if (!receipt || typeof receipt !== "object" || Array.isArray(receipt)) {
        throw new TypeError("transaction receipt must be an object or null");
      }

      const gasUsed = parseQuantity(receipt.gasUsed, "receipt.gasUsed");
      const effectiveGasPrice = parseQuantity(receipt.effectiveGasPrice, "receipt.effectiveGasPrice");
      const executionFee = gasUsed * effectiveGasPrice;
      const type = receipt.type ?? null;
      let l1DataFee = null;
      if (receipt.l1Fee !== undefined && receipt.l1Fee !== null) {
        l1DataFee = parseQuantity(receipt.l1Fee, "receipt.l1Fee");
      } else if (type === "0x7e") {
        // Base deposit transactions do not pay an L1 data fee on Base.
        l1DataFee = 0n;
      }

      const knownTotal = l1DataFee === null ? null : executionFee + l1DataFee;
      if (receipt.status !== "0x0" && receipt.status !== "0x1") {
        throw new TypeError("receipt.status must be 0x0 or 0x1");
      }

      return {
        status: receipt.status === "0x1" ? "success" : "reverted",
        transactionHash: receipt.transactionHash ?? transactionHash,
        blockNumber: receipt.blockNumber ?? null,
        blockHash: receipt.blockHash ?? null,
        from: receipt.from ?? null,
        to: receipt.to ?? null,
        transactionType: type,
        gasUsed: gasUsed.toString(),
        effectiveGasPriceWei: effectiveGasPrice.toString(),
        executionFeeWei: executionFee.toString(),
        l1DataFeeWei: l1DataFee === null ? null : l1DataFee.toString(),
        knownTotalFeeWei: knownTotal === null ? null : knownTotal.toString(),
        feeComponentsComplete: l1DataFee !== null,
      };
    },
  });
}
