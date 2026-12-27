import test from 'node:test';
import assert from 'node:assert/strict';
import { requestBaseRpcWithRetry } from './index.mjs';

function response(status, body, headers = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => headers[name.toLowerCase()] ?? null },
    json: async () => body,
  };
}
function rpcResult(id, result) {
  return { jsonrpc: '2.0', id, result };
}

test('returns a successful JSON-RPC result without sleeping', async () => {
  const waits = [];
  const result = await requestBaseRpcWithRetry({
    rpcUrl: 'https://mainnet.base.org',
    method: 'eth_chainId',
    fetchImpl: async (_url, init) => {
      const req = JSON.parse(init.body);
      return response(200, rpcResult(req.id, '0x2105'));
    },
    sleep: async (ms) => waits.push(ms),
  });
  assert.equal(result, '0x2105');
  assert.deepEqual(waits, []);
});

test('retries HTTP 503 with bounded exponential jitter', async () => {
  let calls = 0;
  const waits = [];
  const result = await requestBaseRpcWithRetry({
    rpcUrl: 'https://mainnet.base.org',
    method: 'eth_blockNumber',
    maxAttempts: 3,
    baseDelayMs: 100,
    maxDelayMs: 500,
    random: () => 0.5,
    sleep: async (ms) => waits.push(ms),
    fetchImpl: async (_url, init) => {
      calls += 1;
      const req = JSON.parse(init.body);
      return calls < 3 ? response(503, {}) : response(200, rpcResult(req.id, '0xabc'));
    },
  });
  assert.equal(result, '0xabc');
  assert.equal(calls, 3);
  assert.deepEqual(waits, [50, 100]);
});

test('honors Retry-After seconds within the configured maximum', async () => {
  let calls = 0;
  const waits = [];
  await requestBaseRpcWithRetry({
    rpcUrl: 'https://mainnet.base.org',
    method: 'eth_blockNumber',
    maxAttempts: 2,
    maxDelayMs: 700,
    random: () => 0,
    sleep: async (ms) => waits.push(ms),
    fetchImpl: async (_url, init) => {
      calls += 1;
      const req = JSON.parse(init.body);
      return calls === 1
        ? response(429, {}, { 'retry-after': '2' })
        : response(200, rpcResult(req.id, '0x2'));
    },
  });
  assert.deepEqual(waits, [700]);
});

test('retries transient network failures', async () => {
  let calls = 0;
  const waits = [];
  const result = await requestBaseRpcWithRetry({
    rpcUrl: 'https://mainnet.base.org',
    method: 'eth_chainId',
    maxAttempts: 2,
    random: () => 0,
    sleep: async (ms) => waits.push(ms),
    fetchImpl: async (_url, init) => {
      calls += 1;
      if (calls === 1) throw new Error('socket hang up');
      return response(200, rpcResult(JSON.parse(init.body).id, '0x2105'));
    },
  });
  assert.equal(result, '0x2105');
  assert.equal(calls, 2);
  assert.deepEqual(waits, [0]);
});

test('does not retry non-transient HTTP statuses', async () => {
  let calls = 0;
  await assert.rejects(requestBaseRpcWithRetry({
    rpcUrl: 'https://mainnet.base.org',
    method: 'eth_blockNumber',
    fetchImpl: async () => { calls += 1; return response(401, {}); },
    sleep: async () => {},
  }), /status 401/);
  assert.equal(calls, 1);
});

test('does not retry JSON-RPC application errors', async () => {
  let calls = 0;
  await assert.rejects(requestBaseRpcWithRetry({
    rpcUrl: 'https://mainnet.base.org',
    method: 'eth_call',
    fetchImpl: async (_url, init) => {
      calls += 1;
      return response(200, { jsonrpc: '2.0', id: JSON.parse(init.body).id, error: { code: -32000, message: 'execution reverted' } });
    },
    sleep: async () => {},
  }), /execution reverted/);
  assert.equal(calls, 1);
});

test('rejects write methods so retrying cannot duplicate side effects', async () => {
  let calls = 0;
  await assert.rejects(requestBaseRpcWithRetry({
    rpcUrl: 'https://mainnet.base.org',
    method: 'eth_sendRawTransaction',
    fetchImpl: async () => { calls += 1; return response(200, {}); },
  }), /allowlisted read-only/);
  assert.equal(calls, 0);
});

test('rejects malformed JSON-RPC response IDs', async () => {
  await assert.rejects(requestBaseRpcWithRetry({
    rpcUrl: 'https://mainnet.base.org',
    method: 'eth_blockNumber',
    fetchImpl: async () => response(200, rpcResult(99, '0x1')),
    sleep: async () => {},
  }), /invalid JSON-RPC response/);
});

test('validates options and stops immediately on abort', async () => {
  await assert.rejects(requestBaseRpcWithRetry({ rpcUrl: 'file:///tmp/rpc', method: 'eth_blockNumber' }), /HTTP\(S\)/);
  await assert.rejects(requestBaseRpcWithRetry({ rpcUrl: 'https://mainnet.base.org', method: 'eth_blockNumber', maxAttempts: 0 }), /maxAttempts/);
  const controller = new AbortController();
  controller.abort();
  let calls = 0;
  await assert.rejects(requestBaseRpcWithRetry({
    rpcUrl: 'https://mainnet.base.org',
    method: 'eth_blockNumber',
    signal: controller.signal,
    fetchImpl: async () => { calls += 1; return response(200, {}); },
  }), { name: 'AbortError' });
  assert.equal(calls, 0);
});
