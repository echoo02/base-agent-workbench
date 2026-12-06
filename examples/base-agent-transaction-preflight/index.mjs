const SUPPORTED_CHAIN_IDS = new Set([8453n, 84532n]);

function parseQuantity(value, label) {
  if (typeof value !== 'string' || !/^0x[0-9a-fA-F]+$/.test(value)) {
    throw new Error(`Invalid ${label} returned by RPC`);
  }
  return BigInt(value);
}

function validateTransaction(tx) {
  if (!tx || typeof tx !== 'object' || Array.isArray(tx)) {
    throw new TypeError('transaction must be an object');
  }
  const allowed = new Set(['from', 'to', 'data', 'value']);
  for (const key of Object.keys(tx)) {
    if (!allowed.has(key)) throw new TypeError(`Unsupported transaction field: ${key}`);
  }
  if (tx.from !== undefined && !/^0x[0-9a-fA-F]{40}$/.test(tx.from)) {
    throw new TypeError('transaction.from must be a 20-byte hex address');
  }
  if (tx.to !== undefined && !/^0x[0-9a-fA-F]{40}$/.test(tx.to)) {
    throw new TypeError('transaction.to must be a 20-byte hex address');
  }
  if (tx.data !== undefined && !/^0x(?:[0-9a-fA-F]{2})*$/.test(tx.data)) {
    throw new TypeError('transaction.data must be even-length hex data');
  }
  if (tx.value !== undefined) parseQuantity(tx.value, 'transaction.value');
}

export async function preflightBaseTransaction({
  rpcUrl,
  transaction,
  maxGasLimit = 5_000_000n,
  timeoutMs = 10_000,
  fetchImpl = fetch,
}) {
  if (typeof rpcUrl !== 'string' || !/^https?:\/\//i.test(rpcUrl)) {
    throw new TypeError('rpcUrl must be an HTTP(S) URL');
  }
  validateTransaction(transaction);

  const gasCeiling = typeof maxGasLimit === 'bigint' ? maxGasLimit : BigInt(maxGasLimit);
  if (gasCeiling <= 0n) throw new RangeError('maxGasLimit must be positive');
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 120_000) {
    throw new RangeError('timeoutMs must be between 1 and 120000');
  }

  let id = 0;
  async function rpc(method, params) {
    const requestId = ++id;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response;
    try {
      response = await fetchImpl(rpcUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: requestId, method, params }),
        signal: controller.signal,
      });
    } catch (error) {
      if (controller.signal.aborted) throw new Error(`${method} timed out after ${timeoutMs}ms`);
      throw error;
    } finally {
      clearTimeout(timer);
    }
    if (!response?.ok) throw new Error(`${method} HTTP request failed`);
    const payload = await response.json();
    if (!payload || payload.jsonrpc !== '2.0' || payload.id !== requestId) {
      throw new Error(`${method} returned an invalid JSON-RPC response`);
    }
    if (payload.error) {
      const detail = payload.error.message || 'JSON-RPC error';
      const error = new Error(`${method} failed: ${detail}`);
      error.rpcCode = payload.error.code;
      error.rpcData = payload.error.data;
      throw error;
    }
    if (!Object.hasOwn(payload, 'result')) throw new Error(`${method} response is missing result`);
    return payload.result;
  }

  const chainId = parseQuantity(await rpc('eth_chainId', []), 'chain ID');
  if (!SUPPORTED_CHAIN_IDS.has(chainId)) {
    throw new Error(`Unsupported chain ID ${chainId}; expected Base Mainnet (8453) or Base Sepolia (84532)`);
  }

  // Simulate first: estimateGas is only requested if eth_call succeeds.
  const callResult = await rpc('eth_call', [transaction, 'latest']);
  const gasHex = await rpc('eth_estimateGas', [transaction]);
  const estimatedGas = parseQuantity(gasHex, 'gas estimate');
  if (estimatedGas === 0n) throw new Error('RPC returned a zero gas estimate');

  return {
    chainId: chainId.toString(),
    simulation: 'success',
    callResult,
    estimatedGas: estimatedGas.toString(),
    withinGasCeiling: estimatedGas <= gasCeiling,
    maxGasLimit: gasCeiling.toString(),
    readyForReview: estimatedGas <= gasCeiling,
    caveat: 'Read-only preflight at the latest state. State can change before inclusion; this does not guarantee execution, estimate fees, sign, or submit the transaction.',
  };
}
