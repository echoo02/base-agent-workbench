import test from 'node:test';
import assert from 'node:assert/strict';
import { quoteBaseEip1559Fees } from './index.mjs';

function mockFetch({ chainId = '0x2105', history, error, badId = false } = {}) {
  const calls = [];
  const fetchImpl = async (_url, init) => {
    const request = JSON.parse(init.body);
    calls.push(request);
    const result = request.method === 'eth_chainId' ? chainId : history;
    return {
      ok: true,
      json: async () => error
        ? { jsonrpc: '2.0', id: request.id, error: { message: error } }
        : { jsonrpc: '2.0', id: badId ? request.id + 1 : request.id, result },
    };
  };
  return { fetchImpl, calls };
}
const history = {
  oldestBlock: '0x64',
  baseFeePerGas: ['0x64', '0x6e', '0x78', '0x82'],
  reward: [['0x5'], ['0x9'], ['0x7']],
};

test('quotes Base Mainnet fees from the next base fee and median rewards', async () => {
  const { fetchImpl, calls } = mockFetch({ history });
  const quote = await quoteBaseEip1559Fees({ rpcUrl: 'https://rpc.example', blockCount: 3, fetchImpl });
  assert.equal(quote.chainId, '8453');
  assert.equal(quote.nextBaseFeePerGasWei, '130');
  assert.equal(quote.medianObservedPriorityFeePerGasWei, '9');
  assert.equal(quote.maxPriorityFeePerGasWei, '11');
  assert.equal(quote.maxFeePerGasWei, '271');
  assert.equal(calls[1].method, 'eth_feeHistory');
  assert.deepEqual(calls[1].params, ['0x3', 'latest', [50]]);
});

test('accepts Base Sepolia', async () => {
  const { fetchImpl } = mockFetch({ chainId: '0x14a34', history });
  const quote = await quoteBaseEip1559Fees({ rpcUrl: 'https://rpc.example', blockCount: 3, fetchImpl });
  assert.equal(quote.chainId, '84532');
});

test('rejects unsupported chains', async () => {
  const { fetchImpl } = mockFetch({ chainId: '0x1', history });
  await assert.rejects(quoteBaseEip1559Fees({ rpcUrl: 'https://rpc.example', fetchImpl }), /Unsupported chain ID/);
});

test('caps the suggested priority fee when a bigint cap is supplied', async () => {
  const { fetchImpl } = mockFetch({ history });
  const quote = await quoteBaseEip1559Fees({ rpcUrl: 'https://rpc.example', blockCount: 3, maxPriorityFeePerGasWei: 8n, fetchImpl });
  assert.equal(quote.maxPriorityFeePerGasWei, '8');
});

test('rejects malformed fee history lengths', async () => {
  const { fetchImpl } = mockFetch({ history: { ...history, reward: [['0x1']] } });
  await assert.rejects(quoteBaseEip1559Fees({ rpcUrl: 'https://rpc.example', blockCount: 3, fetchImpl }), /invalid block or reward history/);
});

test('rejects malformed quantities', async () => {
  const malformed = { ...history, baseFeePerGas: ['0x64', '0x6e', '0x78', '0x00'] };
  const { fetchImpl } = mockFetch({ history: malformed });
  await assert.rejects(quoteBaseEip1559Fees({ rpcUrl: 'https://rpc.example', blockCount: 3, fetchImpl }), /Invalid base fee quantity/);
});

test('rejects JSON-RPC response ID mismatch', async () => {
  const { fetchImpl } = mockFetch({ history, badId: true });
  await assert.rejects(quoteBaseEip1559Fees({ rpcUrl: 'https://rpc.example', fetchImpl }), /invalid JSON-RPC response/);
});

test('rejects invalid configuration and unsafe cap types', async () => {
  await assert.rejects(quoteBaseEip1559Fees({ rpcUrl: 'file:///tmp/rpc' }), /HTTP\(S\)/);
  await assert.rejects(quoteBaseEip1559Fees({ rpcUrl: 'https://rpc.example', blockCount: 0 }), /blockCount/);
  await assert.rejects(quoteBaseEip1559Fees({ rpcUrl: 'https://rpc.example', maxPriorityFeePerGasWei: 4 }), /non-negative bigint/);
});

test('propagates JSON-RPC errors', async () => {
  const { fetchImpl } = mockFetch({ error: 'provider unavailable' });
  await assert.rejects(quoteBaseEip1559Fees({ rpcUrl: 'https://rpc.example', fetchImpl }), /provider unavailable/);
});
