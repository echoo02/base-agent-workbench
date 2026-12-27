const READ_ONLY_METHODS = new Set([
  'eth_chainId',
  'eth_blockNumber',
  'eth_getBlockByNumber',
  'eth_getBalance',
  'eth_call',
  'eth_getTransactionReceipt',
  'eth_getTransactionByHash',
  'eth_getLogs',
  'eth_feeHistory',
  'eth_estimateGas',
  'eth_gasPrice',
  'eth_maxPriorityFeePerGas',
  'eth_getTransactionCount',
]);
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);

function validateInteger(value, name, min, max) {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new RangeError(`${name} must be an integer from ${min} to ${max}`);
  }
}

function retryAfterMs(value, now) {
  if (!value) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds * 1000);
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, date - now()) : null;
}

function abortError(signal) {
  return signal?.aborted === true;
}

export async function requestBaseRpcWithRetry({
  rpcUrl,
  method,
  params = [],
  maxAttempts = 3,
  baseDelayMs = 200,
  maxDelayMs = 3000,
  fetchImpl = fetch,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  random = Math.random,
  now = Date.now,
  signal,
}) {
  if (typeof rpcUrl !== 'string' || !/^https?:\/\//i.test(rpcUrl)) {
    throw new TypeError('rpcUrl must be an HTTP(S) URL');
  }
  if (!READ_ONLY_METHODS.has(method)) {
    throw new TypeError('method must be an allowlisted read-only Ethereum JSON-RPC method');
  }
  if (!Array.isArray(params)) throw new TypeError('params must be an array');
  validateInteger(maxAttempts, 'maxAttempts', 1, 10);
  validateInteger(baseDelayMs, 'baseDelayMs', 0, 60000);
  validateInteger(maxDelayMs, 'maxDelayMs', 0, 120000);
  if (typeof fetchImpl !== 'function' || typeof sleep !== 'function' ||
      typeof random !== 'function' || typeof now !== 'function') {
    throw new TypeError('fetchImpl, sleep, random, and now must be functions');
  }

  let lastError;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    if (abortError(signal)) {
      const error = new Error('RPC request aborted');
      error.name = 'AbortError';
      throw error;
    }
    const id = attempt;
    let retryDelay = null;
    try {
      const response = await fetchImpl(rpcUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
        ...(signal ? { signal } : {}),
      });

      if (!response || typeof response.ok !== 'boolean') {
        throw new Error('RPC transport returned an invalid HTTP response');
      }
      if (!response.ok) {
        const error = new Error(`RPC HTTP request failed with status ${response.status}`);
        error.status = response.status;
        if (RETRYABLE_STATUS.has(response.status)) {
          retryDelay = retryAfterMs(response.headers?.get?.('retry-after'), now);
          lastError = error;
        } else {
          throw error;
        }
      } else {
        const payload = await response.json();
        if (!payload || payload.jsonrpc !== '2.0' || payload.id !== id) {
          throw new Error('RPC returned an invalid JSON-RPC response');
        }
        if (payload.error) {
          const error = new Error(`RPC method failed: ${payload.error.message || 'JSON-RPC error'}`);
          error.code = payload.error.code;
          throw error;
        }
        if (!Object.hasOwn(payload, 'result')) {
          throw new Error('RPC response is missing result');
        }
        return payload.result;
      }
    } catch (error) {
      if (error?.name === 'AbortError' || abortError(signal)) throw error;
      if (error?.status !== undefined && !RETRYABLE_STATUS.has(error.status)) throw error;
      if (error?.status === undefined) {
        // Network failures are transient candidates; protocol/application errors are not.
        if (error?.message?.startsWith('RPC returned') ||
            error?.message?.startsWith('RPC method failed') ||
            error?.message?.startsWith('RPC response is missing') ||
            error?.message?.startsWith('RPC transport returned')) {
          throw error;
        }
        lastError = error;
      }
    }

    if (attempt === maxAttempts) break;
    const exponentialCap = Math.min(maxDelayMs, baseDelayMs * (2 ** (attempt - 1)));
    const jitter = Math.floor(Math.max(0, Math.min(1, random())) * (exponentialCap + 1));
    await sleep(retryDelay === null ? jitter : Math.min(maxDelayMs, retryDelay));
  }
  throw new Error(`RPC request failed after ${maxAttempts} attempts: ${lastError?.message || 'unknown error'}`, {
    cause: lastError,
  });
}

export { READ_ONLY_METHODS };
