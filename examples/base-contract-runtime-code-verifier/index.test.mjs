import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { verifyBaseContractRuntimeCode } from './index.mjs';

const address = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const code = '0x6001600055';
const digest = createHash('sha256').update(Buffer.from(code.slice(2), 'hex')).digest('hex');

function mockFetch({ chainId = '0x2105', runtimeCode = code, errorMethod, wrongId = false } = {}) {
  const calls = [];
  const fetchImpl = async (_url, options) => {
    const request = JSON.parse(options.body);
    calls.push(request);
    const result = request.method === 'eth_chainId' ? chainId : runtimeCode;
    const payload = errorMethod === request.method
      ? { jsonrpc: '2.0', id: request.id, error: { code: -32000, message: 'provider error' } }
      : { jsonrpc: '2.0', id: wrongId ? request.id + 1 : request.id, result };
    return { ok: true, json: async () => payload };
  };
  return { fetchImpl, calls };
}

test('verifies matching runtime bytecode on Base Mainnet', async () => {
  const { fetchImpl, calls } = mockFetch();
  const result = await verifyBaseContractRuntimeCode({ rpcUrl: 'https://base.example', address, expectedSha256: digest, fetchImpl });
  assert.equal(result.verified, true);
  assert.equal(result.chainId, '8453');
  assert.equal(result.codeSizeBytes, 5);
  assert.deepEqual(calls.map((call) => call.method), ['eth_chainId', 'eth_getCode']);
});

test('reports a fingerprint mismatch without treating it as verified', async () => {
  const { fetchImpl } = mockFetch({ runtimeCode: '0x6002600055' });
  const result = await verifyBaseContractRuntimeCode({ rpcUrl: 'https://base.example', address, expectedSha256: digest, fetchImpl });
  assert.equal(result.verified, false);
});

test('supports Base Sepolia and a pinned block number', async () => {
  const { fetchImpl, calls } = mockFetch({ chainId: '0x14a34' });
  const result = await verifyBaseContractRuntimeCode({
    rpcUrl: 'https://sepolia.example', address, expectedSha256: digest,
    expectedChainId: 84532, blockTag: '0x1234', fetchImpl,
  });
  assert.equal(result.verified, true);
  assert.deepEqual(calls[1].params, [address, '0x1234']);
});

test('rejects a wrong chain before requesting contract code', async () => {
  const { fetchImpl, calls } = mockFetch({ chainId: '0x1' });
  await assert.rejects(() => verifyBaseContractRuntimeCode({ rpcUrl: 'https://base.example', address, expectedSha256: digest, fetchImpl }), /Wrong network/);
  assert.equal(calls.length, 1);
});

test('rejects empty code at an address', async () => {
  const { fetchImpl } = mockFetch({ runtimeCode: '0x' });
  await assert.rejects(() => verifyBaseContractRuntimeCode({ rpcUrl: 'https://base.example', address, expectedSha256: digest, fetchImpl }), /No contract runtime code/);
});

test('rejects malformed bytecode and mismatched JSON-RPC IDs', async () => {
  const malformed = mockFetch({ runtimeCode: '0x123' });
  await assert.rejects(() => verifyBaseContractRuntimeCode({ rpcUrl: 'https://base.example', address, expectedSha256: digest, fetchImpl: malformed.fetchImpl }), /malformed bytecode/);
  const wrongId = mockFetch({ wrongId: true });
  await assert.rejects(() => verifyBaseContractRuntimeCode({ rpcUrl: 'https://base.example', address, expectedSha256: digest, fetchImpl: wrongId.fetchImpl }), /invalid JSON-RPC response/);
});

test('surfaces provider errors', async () => {
  const { fetchImpl } = mockFetch({ errorMethod: 'eth_getCode' });
  await assert.rejects(() => verifyBaseContractRuntimeCode({ rpcUrl: 'https://base.example', address, expectedSha256: digest, fetchImpl }), /eth_getCode failed/);
});

test('validates URL, address, fingerprint, network, and block tag', async () => {
  const { fetchImpl } = mockFetch();
  const base = { rpcUrl: 'https://base.example', address, expectedSha256: digest, fetchImpl };
  await assert.rejects(() => verifyBaseContractRuntimeCode({ ...base, rpcUrl: 'file:///tmp/rpc' }), /HTTP\(S\) URL/);
  await assert.rejects(() => verifyBaseContractRuntimeCode({ ...base, address: '0x1234' }), /20-byte/);
  await assert.rejects(() => verifyBaseContractRuntimeCode({ ...base, expectedSha256: 'abc' }), /SHA-256/);
  await assert.rejects(() => verifyBaseContractRuntimeCode({ ...base, expectedChainId: 1 }), /Base Mainnet/);
  await assert.rejects(() => verifyBaseContractRuntimeCode({ ...base, blockTag: 'pending' }), /blockTag/);
});

test('rejects invalid RPC chain ID quantity', async () => {
  const { fetchImpl } = mockFetch({ chainId: '8453' });
  await assert.rejects(() => verifyBaseContractRuntimeCode({ rpcUrl: 'https://base.example', address, expectedSha256: digest, fetchImpl }), /Invalid chain ID/);
});
