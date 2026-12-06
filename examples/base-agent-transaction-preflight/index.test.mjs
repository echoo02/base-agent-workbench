import test from 'node:test';
import assert from 'node:assert/strict';
import { preflightBaseTransaction } from './index.mjs';

const TX = {
  from: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
  to: '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
  value: '0x0',
  data: '0x',
};

function mockFetch({ chainId = '0x2105', callResult = '0x', gas = '0x5208', errorMethod, delay = 0 } = {}) {
  const calls = [];
  const fetchImpl = async (_url, options) => {
    const request = JSON.parse(options.body);
    calls.push(request);
    if (delay) {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, delay);
        options.signal?.addEventListener('abort', () => {
          clearTimeout(timer);
          const error = new Error('The operation was aborted');
          error.name = 'AbortError';
          reject(error);
        }, { once: true });
      });
    }
    if (request.method === errorMethod) {
      return { ok: true, json: async () => ({ jsonrpc: '2.0', id: request.id, error: { code: 3, message: 'execution reverted' } }) };
    }
    const result = request.method === 'eth_chainId' ? chainId
      : request.method === 'eth_call' ? callResult
        : request.method === 'eth_estimateGas' ? gas : null;
    return { ok: true, json: async () => ({ jsonrpc: '2.0', id: request.id, result }) };
  };
  return { fetchImpl, calls };
}

test('simulates and estimates gas on Base Mainnet', async () => {
  const { fetchImpl, calls } = mockFetch({ callResult: '0x1234' });
  const result = await preflightBaseTransaction({ rpcUrl: 'https://base.example', transaction: TX, fetchImpl });
  assert.equal(result.chainId, '8453');
  assert.equal(result.simulation, 'success');
  assert.equal(result.callResult, '0x1234');
  assert.equal(result.estimatedGas, '21000');
  assert.equal(result.readyForReview, true);
  assert.deepEqual(calls.map((call) => call.method), ['eth_chainId', 'eth_call', 'eth_estimateGas']);
  assert.deepEqual(calls[1].params, [TX, 'latest']);
});

test('accepts Base Sepolia', async () => {
  const { fetchImpl } = mockFetch({ chainId: '0x14a34' });
  const result = await preflightBaseTransaction({ rpcUrl: 'https://sepolia.example', transaction: TX, fetchImpl });
  assert.equal(result.chainId, '84532');
});

test('rejects other networks before simulation', async () => {
  const { fetchImpl, calls } = mockFetch({ chainId: '0x1' });
  await assert.rejects(() => preflightBaseTransaction({ rpcUrl: 'https://rpc.example', transaction: TX, fetchImpl }), /Unsupported chain ID/);
  assert.equal(calls.length, 1);
});

test('does not request a gas estimate when simulation reverts', async () => {
  const { fetchImpl, calls } = mockFetch({ errorMethod: 'eth_call' });
  await assert.rejects(() => preflightBaseTransaction({ rpcUrl: 'https://rpc.example', transaction: TX, fetchImpl }), /eth_call failed: execution reverted/);
  assert.deepEqual(calls.map((call) => call.method), ['eth_chainId', 'eth_call']);
});

test('marks estimates above the configured gas ceiling as not ready', async () => {
  const { fetchImpl } = mockFetch({ gas: '0x100000' });
  const result = await preflightBaseTransaction({ rpcUrl: 'https://rpc.example', transaction: TX, maxGasLimit: 50_000n, fetchImpl });
  assert.equal(result.withinGasCeiling, false);
  assert.equal(result.readyForReview, false);
});

test('rejects malformed addresses and unsupported fields', async () => {
  const { fetchImpl } = mockFetch();
  await assert.rejects(() => preflightBaseTransaction({ rpcUrl: 'https://rpc.example', transaction: { ...TX, to: '0x1234' }, fetchImpl }), /transaction.to/);
  await assert.rejects(() => preflightBaseTransaction({ rpcUrl: 'https://rpc.example', transaction: { ...TX, privateKey: 'secret' }, fetchImpl }), /Unsupported transaction field/);
});

test('rejects invalid RPC URL and gas ceiling', async () => {
  const { fetchImpl } = mockFetch();
  await assert.rejects(() => preflightBaseTransaction({ rpcUrl: 'file:///tmp/rpc', transaction: TX, fetchImpl }), /HTTP\(S\) URL/);
  await assert.rejects(() => preflightBaseTransaction({ rpcUrl: 'https://rpc.example', transaction: TX, maxGasLimit: 0n, fetchImpl }), /maxGasLimit/);
});

test('times out a stalled RPC request', async () => {
  const { fetchImpl } = mockFetch({ delay: 50 });
  await assert.rejects(() => preflightBaseTransaction({ rpcUrl: 'https://rpc.example', transaction: TX, timeoutMs: 5, fetchImpl }), /timed out/);
});
