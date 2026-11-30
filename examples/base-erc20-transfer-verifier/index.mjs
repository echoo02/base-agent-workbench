const TRANSFER_TOPIC =
  "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

const ADDRESS_PATTERN = /^0x[0-9a-fA-F]{40}$/;
const UINT_PATTERN = /^(0|[1-9][0-9]*)$/;

function assertAddress(value, name) {
  if (typeof value !== "string" || !ADDRESS_PATTERN.test(value)) {
    throw new TypeError(`${name} must be a 20-byte EVM address`);
  }
  return value.toLowerCase();
}

function addressTopic(address) {
  return `0x${"0".repeat(24)}${address.slice(2)}`;
}

function parseChainId(value) {
  if (typeof value !== "string" || !/^0x[0-9a-f]+$/i.test(value)) {
    throw new Error("RPC returned an invalid chain ID");
  }
  return BigInt(value);
}

async function rpcRequest(rpcUrl, method, params, fetchImpl, id) {
  const response = await fetchImpl(rpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
  });

  if (!response || response.ok !== true) {
    throw new Error(`RPC HTTP request failed for ${method}`);
  }

  const payload = await response.json();
  if (!payload || payload.jsonrpc !== "2.0" || payload.id !== id) {
    throw new Error(`Malformed JSON-RPC response for ${method}`);
  }
  if (payload.error) {
    throw new Error(`RPC ${method} error: ${payload.error.message ?? "unknown error"}`);
  }
  if (!Object.prototype.hasOwnProperty.call(payload, "result")) {
    throw new Error(`RPC ${method} response is missing result`);
  }
  return payload.result;
}

/**
 * Verify that a mined Base transaction emitted the expected ERC-20 Transfer event.
 * amountRaw is the exact uint256 token amount in the token's smallest units.
 * This function is read-only and never signs or broadcasts a transaction.
 */
export async function verifyBaseErc20Transfer({
  rpcUrl,
  chainId,
  txHash,
  tokenAddress,
  fromAddress,
  toAddress,
  amountRaw,
  fetchImpl = globalThis.fetch,
}) {
  if (typeof rpcUrl !== "string" || !/^https?:\/\//i.test(rpcUrl)) {
    throw new TypeError("rpcUrl must be an HTTP(S) URL");
  }
  if (!Number.isSafeInteger(chainId) || chainId <= 0) {
    throw new TypeError("chainId must be a positive safe integer");
  }
  if (typeof txHash !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(txHash)) {
    throw new TypeError("txHash must be a 32-byte transaction hash");
  }
  if (typeof amountRaw !== "string" || !UINT_PATTERN.test(amountRaw)) {
    throw new TypeError("amountRaw must be a non-negative integer string");
  }
  if (typeof fetchImpl !== "function") {
    throw new TypeError("fetchImpl must be a function");
  }

  const token = assertAddress(tokenAddress, "tokenAddress");
  const from = assertAddress(fromAddress, "fromAddress");
  const to = assertAddress(toAddress, "toAddress");

  const actualChainId = parseChainId(
    await rpcRequest(rpcUrl, "eth_chainId", [], fetchImpl, 1),
  );
  if (actualChainId !== BigInt(chainId)) {
    throw new Error(
      `Wrong network: expected chain ID ${chainId}, received ${actualChainId}`,
    );
  }

  const receipt = await rpcRequest(
    rpcUrl,
    "eth_getTransactionReceipt",
    [txHash],
    fetchImpl,
    2,
  );
  if (receipt === null) {
    return {
      mined: false,
      successful: false,
      transferVerified: false,
      reason: "Transaction is not mined or is not visible to this RPC endpoint",
    };
  }
  if (typeof receipt !== "object" || !Array.isArray(receipt.logs)) {
    throw new Error("RPC returned a malformed transaction receipt");
  }

  const successful = receipt.status === "0x1";
  if (!successful) {
    return {
      mined: true,
      successful: false,
      transferVerified: false,
      blockNumber: receipt.blockNumber ?? null,
      reason: "Transaction receipt indicates execution failure",
    };
  }

  const expectedFrom = addressTopic(from);
  const expectedTo = addressTopic(to);
  const expectedAmount = BigInt(amountRaw);
  let matchingEvents = 0;

  for (const log of receipt.logs) {
    if (
      !log ||
      typeof log.address !== "string" ||
      log.address.toLowerCase() !== token ||
      !Array.isArray(log.topics) ||
      log.topics.length !== 3 ||
      typeof log.topics[0] !== "string" ||
      log.topics[0].toLowerCase() !== TRANSFER_TOPIC ||
      typeof log.topics[1] !== "string" ||
      typeof log.topics[2] !== "string" ||
      typeof log.data !== "string" ||
      !/^0x[0-9a-fA-F]{64}$/.test(log.data)
    ) {
      continue;
    }

    if (
      log.topics[1].toLowerCase() === expectedFrom &&
      log.topics[2].toLowerCase() === expectedTo &&
      BigInt(log.data) === expectedAmount
    ) {
      matchingEvents += 1;
    }
  }

  return {
    mined: true,
    successful: true,
    transferVerified: matchingEvents > 0,
    blockNumber: receipt.blockNumber ?? null,
    matchingEvents,
    reason:
      matchingEvents > 0
        ? "Expected ERC-20 Transfer event found"
        : "No matching ERC-20 Transfer event found in the receipt",
  };
}

export { TRANSFER_TOPIC };
