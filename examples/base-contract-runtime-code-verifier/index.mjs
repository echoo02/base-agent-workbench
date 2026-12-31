import { createHash } from 'node:crypto';

const BASE_CHAIN_IDS = new Set(['8453', '84532']);

function parseRpcQuantity(value, label) {
  if (typeof value !== 'string' || !/^0x(?:0|[1-9a-fA-F][0-9a-fA-F]*)$/.test(value)) {
    throw new Error(`Invalid ${label} returned by RPC`);
  }
  return BigInt(value);
}

function validateBlockTag(blockTag) {
  if (typeof blockTag !== 'string' || !(
    ['latest', 'safe', 'finalized'].includes(blockTag) ||
    /^0x(?:0|[1-9a-fA-F][0-9a-fA-F]*)$/.test(blockTag)
  )) {
    throw new TypeError('blockTag must be latest, safe, finalized, or a hex block number');
  }
}

export async function verifyBaseContractRuntimeCode({
  rpcUrl,
  address,
  expectedSha256,
  blockTag = 'latest',
  expectedChainId = 8453,
  timeoutMs = 10_000,
  fetchImpl = fetch,
}) {
  if (typeof rpcUrl !== 'string' || !/^https?:\/\//i.test(rpcUrl)) {
    throw new TypeError('rpcUrl must be an HTTP(S) URL');
  }
  if (typeof address !== 'string' || !/^0x[0-9a-fA-F]{40}$/.test(address)) {
    throw new TypeError('address must be a 20-byte hex address');
  }
  if (typeof expectedSha256 !== 'string' || !/^[0-9a-f]{64}$/i.test(expectedSha256)) {
    throw new TypeError('expectedSha256 must be a 32-byte SHA-256 hex digest');
  }
  const expectedChain = String(expectedChainId);
  if (!BASE_CHAIN_IDS.has(expectedChain)) {
    throw new RangeError('expectedChainId must be Base Mainnet (8453) or Base Sepolia (84532)');
  }
  validateBlockTag(blockTag);
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 120_000) {
    throw new RangeError('timeoutMs must be between 1 and 120000');
  }

  let requestId = 0;
  async function rpc(method, params) {
    const id = ++requestId;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response;
    try {
      response = await fetchImpl(rpcUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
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
    if (!payload || payload.jsonrpc !== '2.0' || payload.id !== id) {
      throw new Error(`${method} returned an invalid JSON-RPC response`);
    }
    if (payload.error) throw new Error(`${method} failed: ${payload.error.message || 'JSON-RPC error'}`);
    if (!Object.hasOwn(payload, 'result')) throw new Error(`${method} response is missing result`);
    return payload.result;
  }

  const chainId = parseRpcQuantity(await rpc('eth_chainId', []), 'chain ID').toString();
  if (chainId !== expectedChain) {
    throw new Error(`Wrong network: expected chain ID ${expectedChain}, received ${chainId}`);
  }
  const code = await rpc('eth_getCode', [address, blockTag]);
  if (typeof code !== 'string' || !/^0x(?:[0-9a-fA-F]{2})*$/.test(code)) {
    throw new Error('eth_getCode returned malformed bytecode');
  }
  if (code === '0x') throw new Error('No contract runtime code found at the requested address and block');

  const runtimeCode = Buffer.from(code.slice(2), 'hex');
  const actualSha256 = createHash('sha256').update(runtimeCode).digest('hex');
  const verified = actualSha256 === expectedSha256.toLowerCase();

  return {
    verified,
    chainId,
    address,
    blockTag,
    codeSizeBytes: runtimeCode.length,
    expectedSha256: expectedSha256.toLowerCase(),
    actualSha256,
    caveat: 'SHA-256 is an application-level fingerprint, not Ethereum keccak256 codehash. Proxy implementations may change independently; verify proxy and implementation slots separately. A match does not prove contract safety.',
  };
}
