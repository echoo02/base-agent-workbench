function validateRpcUrl(rpcUrl) {
  if (typeof rpcUrl !== 'string') throw new TypeError('rpcUrl must be an HTTP(S) URL');
  let parsed;
  try {
    parsed = new URL(rpcUrl);
  } catch {
    throw new TypeError('rpcUrl must be a valid HTTP(S) URL');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new TypeError('rpcUrl must use HTTP or HTTPS');
  }
}

function validateRequests(requests) {
  if (!Array.isArray(requests) || requests.length === 0 || requests.length > 100) {
    throw new RangeError('requests must be an array containing between 1 and 100 requests');
  }

  return requests.map((request, index) => {
    if (!request || typeof request !== 'object' || Array.isArray(request)) {
      throw new TypeError(`requests[${index}] must be an object`);
    }
    if (typeof request.method !== 'string' || request.method.trim() === '') {
      throw new TypeError(`requests[${index}].method must be a non-empty string`);
    }
    const params = request.params === undefined ? [] : request.params;
    if (!Array.isArray(params) && (!params || typeof params !== 'object')) {
      throw new TypeError(`requests[${index}].params must be an array or object`);
    }
    return { jsonrpc: '2.0', id: index + 1, method: request.method, params };
  });
}

/**
 * Send a JSON-RPC batch to a Base-compatible HTTP endpoint.
 * Results are returned in request order, regardless of response order.
 * Individual JSON-RPC errors are returned as per-item error values.
 */
export async function sendBaseRpcBatch({
  rpcUrl,
  requests,
  fetchImpl = fetch,
  timeoutMs = 10_000,
}) {
  validateRpcUrl(rpcUrl);
  const payload = validateRequests(requests);

  if (typeof fetchImpl !== 'function') throw new TypeError('fetchImpl must be a function');
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 120_000) {
    throw new RangeError('timeoutMs must be an integer between 1 and 120000');
  }

  const response = await fetchImpl(rpcUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!response || response.ok !== true) {
    throw new Error('Base RPC batch HTTP request failed');
  }

  let responses;
  try {
    responses = await response.json();
  } catch {
    throw new Error('Base RPC batch returned invalid JSON');
  }
  if (!Array.isArray(responses)) {
    throw new Error('Base RPC batch response must be an array');
  }

  const expectedIds = new Set(payload.map((item) => item.id));
  const byId = new Map();

  for (const item of responses) {
    if (!item || typeof item !== 'object' || Array.isArray(item) ||
        item.jsonrpc !== '2.0' || !Number.isInteger(item.id)) {
      throw new Error('Base RPC batch contains an invalid JSON-RPC response');
    }
    if (!expectedIds.has(item.id)) {
      throw new Error(`Base RPC batch returned an unexpected response id: ${item.id}`);
    }
    if (byId.has(item.id)) {
      throw new Error(`Base RPC batch returned duplicate response id: ${item.id}`);
    }

    const hasResult = Object.hasOwn(item, 'result');
    const hasError = Object.hasOwn(item, 'error');
    if (hasResult === hasError) {
      throw new Error(`Base RPC response ${item.id} must contain exactly one of result or error`);
    }
    if (hasError && (!item.error || typeof item.error !== 'object' ||
        !Number.isInteger(item.error.code) || typeof item.error.message !== 'string')) {
      throw new Error(`Base RPC response ${item.id} contains an invalid error object`);
    }
    byId.set(item.id, item);
  }

  if (byId.size !== payload.length) {
    const missing = payload.filter((item) => !byId.has(item.id)).map((item) => item.id);
    throw new Error(`Base RPC batch is missing response ids: ${missing.join(', ')}`);
  }

  return payload.map((request) => {
    const item = byId.get(request.id);
    return Object.hasOwn(item, 'error')
      ? { id: request.id, method: request.method, error: item.error }
      : { id: request.id, method: request.method, result: item.result };
  });
}
