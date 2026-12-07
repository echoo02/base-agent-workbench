const BASE_CHAIN_IDS = new Set([8453, 84532]);

function parseQuantity(value, label) {
  if (typeof value !== "string" || !/^0x[0-9a-fA-F]+$/.test(value)) {
    throw new Error(`RPC returned an invalid ${label}`);
  }
  return BigInt(value);
}

function validateRpcUrl(rpcUrl) {
  if (typeof rpcUrl !== "string") throw new TypeError("rpcUrl must be a string");
  let parsed;
  try { parsed = new URL(rpcUrl); } catch {
    throw new TypeError("rpcUrl must be a valid HTTP(S) URL");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new TypeError("rpcUrl must use HTTP or HTTPS");
  }
}

export async function probeBaseRpc({
  rpcUrl, expectedChainId = 8453, timeoutMs = 5000, fetchImpl = fetch,
} = {}) {
  validateRpcUrl(rpcUrl);
  if (!BASE_CHAIN_IDS.has(expectedChainId)) {
    throw new RangeError("expectedChainId must be Base Mainnet (8453) or Base Sepolia (84532)");
  }
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 120000) {
    throw new RangeError("timeoutMs must be between 1 and 120000");
  }
  if (typeof fetchImpl !== "function") throw new TypeError("fetchImpl must be a function");

  const startedAt = Date.now();
  let requestId = 0;
  async function rpc(method) {
    const id = ++requestId;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(rpcUrl, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id, method, params: [] }),
        signal: controller.signal,
      });
      if (!response?.ok) throw new Error(`${method} HTTP request failed`);
      const payload = await response.json();
      if (!payload || payload.jsonrpc !== "2.0" || payload.id !== id) {
        throw new Error(`${method} returned an invalid JSON-RPC response`);
      }
      if (payload.error) {
        throw new Error(`${method} failed: ${payload.error.message || "JSON-RPC error"}`);
      }
      if (!Object.hasOwn(payload, "result")) throw new Error(`${method} response is missing result`);
      return payload.result;
    } catch (error) {
      if (controller.signal.aborted) throw new Error(`${method} timed out after ${timeoutMs}ms`);
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  try {
    const chainId = parseQuantity(await rpc("eth_chainId"), "chain ID");
    if (chainId !== BigInt(expectedChainId)) {
      throw new Error(`Wrong network: expected chain ID ${expectedChainId}, received ${chainId}`);
    }
    const blockNumber = parseQuantity(await rpc("eth_blockNumber"), "block number");
    return Object.freeze({
      healthy: true, chainId: chainId.toString(), blockNumber: blockNumber.toString(),
      latencyMs: Date.now() - startedAt, error: null,
    });
  } catch (error) {
    return Object.freeze({
      healthy: false, chainId: null, blockNumber: null,
      latencyMs: Date.now() - startedAt,
      error: error instanceof Error ? error.message : "Unknown RPC probe failure",
    });
  }
}

export async function findHealthyBaseRpc({
  rpcUrls, expectedChainId = 8453, timeoutMs = 5000, fetchImpl = fetch,
} = {}) {
  if (!Array.isArray(rpcUrls) || rpcUrls.length === 0) {
    throw new TypeError("rpcUrls must be a non-empty array");
  }
  const probes = [];
  for (const rpcUrl of rpcUrls) {
    const result = await probeBaseRpc({ rpcUrl, expectedChainId, timeoutMs, fetchImpl });
    probes.push(result);
    if (result.healthy) {
      return Object.freeze({
        selectedRpcUrl: rpcUrl, selectedIndex: probes.length - 1,
        probes: Object.freeze(probes),
      });
    }
  }
  return Object.freeze({
    selectedRpcUrl: null, selectedIndex: -1, probes: Object.freeze(probes),
  });
}
