const BASE_CHAIN_IDS = new Set([8453, 84532]);
const HASH = /^0x[0-9a-f]{64}$/i;
const ADDRESS = /^0x[0-9a-f]{40}$/i;
const QUANTITY = /^0x(?:0|[1-9a-f][0-9a-f]*)$/i;
const DECIMAL = /^(0|[1-9][0-9]*)$/;
const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

function normalizeAddress(value, name) {
  if (typeof value !== "string" || !ADDRESS.test(value)) {
    throw new TypeError(name + " must be a 20-byte 0x-prefixed address");
  }
  return value.toLowerCase();
}

function parseQuantity(value, name) {
  if (typeof value !== "string" || !QUANTITY.test(value)) {
    throw new TypeError(name + " must be a canonical hexadecimal JSON-RPC quantity");
  }
  return BigInt(value);
}

function parseTopicAddress(topic, name) {
  if (typeof topic !== "string" || !/^0x[0-9a-f]{64}$/i.test(topic)) {
    throw new TypeError(name + " must be a 32-byte topic");
  }
  if (!/^0{24}$/i.test(topic.slice(2, 26))) {
    throw new TypeError(name + " has non-zero address padding");
  }
  return "0x" + topic.slice(-40).toLowerCase();
}

/**
 * Verify an expected ERC-20 payment from a mined Base transaction receipt.
 * Amounts are compared as raw token base units; no floating-point arithmetic is used.
 */
export function createBaseUsdcPaymentReceiptVerifier({
  rpcUrl,
  expectedChainId,
  tokenAddress,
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
  const token = normalizeAddress(tokenAddress, "tokenAddress");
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
    async verify({
      transactionHash,
      recipient,
      amount,
      sender,
      minConfirmations = 1,
    } = {}) {
      if (typeof transactionHash !== "string" || !HASH.test(transactionHash)) {
        throw new TypeError("transactionHash must be a 32-byte 0x-prefixed hash");
      }
      const expectedRecipient = normalizeAddress(recipient, "recipient");
      const expectedSender = sender === undefined ? null : normalizeAddress(sender, "sender");
      if (typeof amount !== "string" || !DECIMAL.test(amount) || BigInt(amount) <= 0n) {
        throw new TypeError("amount must be a positive decimal integer string in token base units");
      }
      const expectedAmount = BigInt(amount);
      if (!Number.isSafeInteger(minConfirmations) || minConfirmations < 1) {
        throw new TypeError("minConfirmations must be a positive safe integer");
      }

      const chainId = parseQuantity(await rpc("eth_chainId", []), "eth_chainId");
      if (chainId !== BigInt(expectedChainId)) {
        throw new Error("Wrong chain: expected " + expectedChainId + ", received " + chainId);
      }
      const receipt = await rpc("eth_getTransactionReceipt", [transactionHash]);
      if (receipt === null) {
        return { status: "pending", chainId: chainId.toString(), transactionHash: transactionHash.toLowerCase() };
      }
      if (!receipt || typeof receipt !== "object" || Array.isArray(receipt)) {
        throw new TypeError("eth_getTransactionReceipt must return a receipt object or null");
      }
      if (typeof receipt.transactionHash !== "string" || !HASH.test(receipt.transactionHash)) {
        throw new TypeError("receipt.transactionHash must be a 32-byte hash");
      }
      if (receipt.transactionHash.toLowerCase() !== transactionHash.toLowerCase()) {
        throw new Error("Receipt transaction hash does not match the requested transaction");
      }
      if (typeof receipt.status !== "string" || !QUANTITY.test(receipt.status)) {
        throw new TypeError("receipt.status must be a hexadecimal JSON-RPC quantity");
      }
      if (parseQuantity(receipt.status, "receipt.status") !== 1n) {
        return { status: "reverted", chainId: chainId.toString(), transactionHash: transactionHash.toLowerCase() };
      }
      if (typeof receipt.blockHash !== "string" || !HASH.test(receipt.blockHash)) {
        throw new TypeError("receipt.blockHash must be a 32-byte hash");
      }
      const blockNumber = parseQuantity(receipt.blockNumber, "receipt.blockNumber");
      const head = parseQuantity(await rpc("eth_blockNumber", []), "eth_blockNumber");
      if (head < blockNumber) {
        return { status: "confirming", canonical: null, chainId: chainId.toString(), blockNumber: blockNumber.toString(), confirmations: 0, minConfirmations };
      }
      const block = await rpc("eth_getBlockByNumber", ["0x" + blockNumber.toString(16), false]);
      if (block === null) {
        return { status: "block_unavailable", canonical: null, chainId: chainId.toString(), blockNumber: blockNumber.toString(), confirmations: 0, minConfirmations };
      }
      if (!block || typeof block !== "object" || typeof block.hash !== "string" || !HASH.test(block.hash)) {
        throw new TypeError("canonical block response must contain a valid hash");
      }
      if (block.hash.toLowerCase() !== receipt.blockHash.toLowerCase()) {
        return { status: "reorged", canonical: false, chainId: chainId.toString(), blockNumber: blockNumber.toString(), confirmations: 0, minConfirmations };
      }

      if (!Array.isArray(receipt.logs)) throw new TypeError("receipt.logs must be an array");
      let paidAmount = 0n;
      let matchingTransfers = 0;
      for (const log of receipt.logs) {
        if (!log || typeof log !== "object" || Array.isArray(log)) continue;
        if (typeof log.address !== "string" || !ADDRESS.test(log.address) || log.address.toLowerCase() !== token) continue;
        if (!Array.isArray(log.topics) || typeof log.topics[0] !== "string" || log.topics[0].toLowerCase() !== TRANSFER_TOPIC) continue;
        if (log.topics.length < 3) throw new TypeError("ERC-20 Transfer log is missing indexed addresses");
        const from = parseTopicAddress(log.topics[1], "Transfer.from");
        const to = parseTopicAddress(log.topics[2], "Transfer.to");
        if (typeof log.data !== "string" || !/^0x[0-9a-f]{64}$/i.test(log.data)) {
          throw new TypeError("Transfer.data must encode one uint256 amount");
        }
        if (to === expectedRecipient && (expectedSender === null || from === expectedSender)) {
          paidAmount += BigInt(log.data);
          matchingTransfers += 1;
        }
      }

      const confirmationsBig = head - blockNumber + 1n;
      const confirmations = confirmationsBig > BigInt(Number.MAX_SAFE_INTEGER)
        ? Number.MAX_SAFE_INTEGER
        : Number(confirmationsBig);
      const paymentMatched = paidAmount === expectedAmount;
      return {
        status: !paymentMatched ? "payment_mismatch" : confirmations >= minConfirmations ? "confirmed" : "confirming",
        canonical: true,
        paymentMatched,
        chainId: chainId.toString(),
        transactionHash: transactionHash.toLowerCase(),
        tokenAddress: token,
        recipient: expectedRecipient,
        sender: expectedSender,
        expectedAmount: expectedAmount.toString(),
        paidAmount: paidAmount.toString(),
        matchingTransfers,
        blockNumber: blockNumber.toString(),
        confirmations,
        minConfirmations,
      };
    },
  });
}
