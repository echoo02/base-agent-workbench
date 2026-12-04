import test from 'node:test';
import assert from 'node:assert/strict';
import { sendBaseRpcBatch } from './index.mjs';

const rpcUrl = 'https://mainnet.base.org';

function mockFetch(payload, options = {}) {
  return async (_url, init) => {
    options.onRequest?.(init);
    return {
      ok: options.ok ?? true,
      json: async () => payload,
    };
  };
}

test('matches responses by ID and returns them in original request order', async () => {
  const result = await sendBaseRpcBatch({
    rpcUrl,
    requests: [
      { method: 'eth_chainId' },
      { method: 'eth_blockNumber' },
    ],
    fetchImpl: mockFetch([
      { jsonrpc: '2.0', id: 2, result: '0x1234' },
      { jsonrpc: '2.0', id: 1, result: '0x2105' },
    ]),
  });

  assert.deepEqual(result, [
    { id: 1, method: 'eth_chainId', result: '0x2105' },
    { id: 2, method: 'eth_blockNumber', result: '0x1234' },
  ]);
});

test('preserves individual JSON-RPC errors without discarding successful results', async () => {
  const result = await sendBaseRpcBatch({
    rpcUrl,
    requests: [{ method: 'eth_chainId' }, { method: 'eth_getBalance', params: ['0xabc', 'latest'] }],
    fetchImpl: mockFetch([
      { jsonrpc: '2.0', id: 1, result: '0x2105' },
      { jsonrpc: '2.0', id: 2, error: { code: -32602, message: 'Invalid params' } },
    ]),
  });

  assert.equal(result[0].result, '0x2105');
  assert.deepEqual(result[1].error, { code: -32602, message: 'Invalid params' });
});

test('sends a JSON-RPC 2.0 array with unique numeric IDs', async () => {
  let sent;
  await sendBaseRpcBatch({
    rpcUrl,
    requests: [{ method: 'eth_chainId' }, { method: 'eth_blockNumber', params: [] }],
    fetchImpl: mockFetch([
      { jsonrpc: '2.0', id: 1, result: '0x2105' },
      { jsonrpc: '2.0', id: 2, result: '0x1' },
    ], { onRequest: (init) => { sent = JSON.parse(init.body); } }),
  });

  assert.deepEqual(sent.map((item) => item.id), [1, 2]);
  assert.ok(sent.every((item) => item.jsonrpc === '2.0'));
});

test('rejects invalid URLs and unsupported protocols', async () => {
  await assert.rejects(() => sendBaseRpcBatch({
    rpcUrl: 'file:///tmp/rpc', requests: [{ method: 'eth_chainId' }],
  }), /HTTP or HTTPS/);
  await assert.rejects(() => sendBaseRpcBatch({
    rpcUrl: 'not-a-url', requests: [{ method: 'eth_chainId' }],
  }), /valid HTTP/);
});

test('rejects empty, oversized, and malformed request lists', async () => {
  await assert.rejects(() => sendBaseRpcBatch({ rpcUrl, requests: [] }), /between 1 and 100/);
  await assert.rejects(() => sendBaseRpcBatch({
    rpcUrl, requests: Array.from({ length: 101 }, () => ({ method: 'eth_chainId' })),
  }), /between 1 and 100/);
  await assert.rejects(() => sendBaseRpcBatch({ rpcUrl, requests: [{ method: '' }] }), /non-empty/);
  await assert.rejects(() => sendBaseRpcBatch({ rpcUrl, requests: [{ method: 'eth_call', params: null }] }), /params/);
});

test('rejects non-successful HTTP responses', async () => {
  await assert.rejects(() => sendBaseRpcBatch({
    rpcUrl, requests: [{ method: 'eth_chainId' }], fetchImpl: mockFetch([], { ok: false }),
  }), /HTTP request failed/);
});

test('rejects non-array, malformed, unexpected, duplicate, and missing responses', async () => {
  const request = [{ method: 'eth_chainId' }];
  await assert.rejects(() => sendBaseRpcBatch({
    rpcUrl, requests: request, fetchImpl: mockFetch({ jsonrpc: '2.0', id: 1, result: '0x2105' }),
  }), /must be an array/);
  await assert.rejects(() => sendBaseRpcBatch({
    rpcUrl, requests: request, fetchImpl: mockFetch([{ jsonrpc: '1.0', id: 1, result: '0x2105' }]),
  }), /invalid JSON-RPC response/);
  await assert.rejects(() => sendBaseRpcBatch({
    rpcUrl, requests: request, fetchImpl: mockFetch([{ jsonrpc: '2.0', id: 99, result: '0x2105' }]),
  }), /unexpected response id/);
  await assert.rejects(() => sendBaseRpcBatch({
    rpcUrl, requests: request, fetchImpl: mockFetch([
      { jsonrpc: '2.0', id: 1, result: '0x2105' },
      { jsonrpc: '2.0', id: 1, result: '0x2105' },
    ]),
  }), /duplicate response id/);
  await assert.rejects(() => sendBaseRpcBatch({
    rpcUrl, requests: request, fetchImpl: mockFetch([]),
  }), /missing response ids/);
});

test('rejects responses containing both result and error or an invalid error', async () => {
  await assert.rejects(() => sendBaseRpcBatch({
    rpcUrl, requests: [{ method: 'eth_chainId' }],
    fetchImpl: mockFetch([{ jsonrpc: '2.0', id: 1, result: '0x2105', error: { code: -1, message: 'bad' } }]),
  }), /exactly one/);
  await assert.rejects(() => sendBaseRpcBatch({
    rpcUrl, requests: [{ method: 'eth_chainId' }],
    fetchImpl: mockFetch([{ jsonrpc: '2.0', id: 1, error: { code: 'bad', message: 4 } }]),
  }), /invalid error object/);
});

test('validates timeout bounds', async () => {
  await assert.rejects(() => sendBaseRpcBatch({
    rpcUrl, requests: [{ method: 'eth_chainId' }], timeoutMs: 0,
  }), /timeoutMs/);
});

test('supports object-style JSON-RPC params', async () => {
  const result = await sendBaseRpcBatch({
    rpcUrl,
    requests: [{ method: 'eth_getBlockByNumber', params: { blockNumber: 'latest' } }],
    fetchImpl: mockFetch([{ jsonrpc: '2.0', id: 1, result: { number: '0x1' } }]),
  });
  assert.deepEqual(result[0].result, { number: '0x1' });
});
