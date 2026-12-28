const CACHEABLE_METHODS = new Set([
  'eth_getBalance',
  'eth_getCode',
  'eth_getStorageAt',
  'eth_getTransactionCount',
  'eth_call',
  'eth_getBlockByNumber',
  'eth_getBlockByHash',
  'eth_getTransactionByHash',
  'eth_getTransactionReceipt',
]);

function isPinnedRead(method, params) {
  if (!CACHEABLE_METHODS.has(method) || !Array.isArray(params)) return false;
  if (method === 'eth_getBlockByHash' || method === 'eth_getTransactionByHash' ||
      method === 'eth_getTransactionReceipt') {
    return typeof params[0] === 'string' && params[0].length > 0;
  }
  if (method === 'eth_getBlockByNumber') {
    return typeof params[0] === 'string' && /^0x(?:0|[1-9a-fA-F][0-9a-fA-F]*)$/.test(params[0]);
  }
  const tag = params[params.length - 1];
  if (typeof tag === 'string') return /^0x(?:0|[1-9a-fA-F][0-9a-fA-F]*)$/.test(tag);
  return tag && typeof tag === 'object' && typeof tag.blockHash === 'string' &&
    /^0x[0-9a-fA-F]{64}$/.test(tag.blockHash) && tag.requireCanonical !== false;
}

function copy(value) {
  return value === undefined ? undefined : structuredClone(value);
}

export function createBaseRpcReadCache({
  maxEntries = 256,
  ttlMs = 15_000,
  now = Date.now,
} = {}) {
  if (!Number.isSafeInteger(maxEntries) || maxEntries < 1 || maxEntries > 100_000) {
    throw new RangeError('maxEntries must be an integer from 1 to 100000');
  }
  if (!Number.isSafeInteger(ttlMs) || ttlMs < 1 || ttlMs > 86_400_000) {
    throw new RangeError('ttlMs must be an integer from 1 to 86400000');
  }
  if (typeof now !== 'function') throw new TypeError('now must be a function');

  const entries = new Map();

  async function read(request, fetchRpc) {
    if (!request || typeof request.method !== 'string' || !Array.isArray(request.params)) {
      throw new TypeError('request must contain a method and params array');
    }
    if (typeof fetchRpc !== 'function') throw new TypeError('fetchRpc must be a function');

    // Latest/pending reads and all non-allowlisted methods always reach the provider.
    if (!isPinnedRead(request.method, request.params)) return fetchRpc(copy(request));

    const key = JSON.stringify([request.method, request.params]);
    const currentTime = now();
    const cached = entries.get(key);
    if (cached && cached.expiresAt > currentTime) {
      entries.delete(key);
      entries.set(key, cached);
      return copy(cached.value);
    }
    if (cached) entries.delete(key);

    const value = await fetchRpc(copy(request));
    if (value !== undefined) {
      entries.set(key, { value: copy(value), expiresAt: currentTime + ttlMs });
      while (entries.size > maxEntries) entries.delete(entries.keys().next().value);
    }
    return copy(value);
  }

  return {
    read,
    clear() { entries.clear(); },
    get size() { return entries.size; },
  };
}
