import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateBaseTotalFee, GAS_PRICE_ORACLE } from './index.mjs';

const TX = { from: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', to: '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', value: '0x0', data: '0x' };
const word = (n) => `0x${BigInt(n).toString(16).padStart(64, '0')}`;

function mockFetch(overrides = {}) {
  const calls = [];
  const results = {
    eth_chainId: '0x2105',
    eth_estimateGas: '0x5208',
    eth_getBlockByNumber: { baseFeePerGas: '0x3b9aca00' },
    eth_maxPriorityFeePerGas: '0x3b9aca0',
    eth_call: { '0xf1c7a58b': word(7000), '0x275aedd2': word(900) },
    ...overrides,
  };
  const fetchImpl = async (_url, options) => {
    const request = JSON.parse(options.body);
    calls.push(request);
    const methodResults = results[request.method];
    const result = request.method === 'eth_call'
      ? methodResults[request.params[0].data.slice(0, 10)]
      : methodResults;
    return { ok: true, json: async () => ({ jsonrpc: '2.0', id: request.id, result }) };
  };
  return { fetchImpl, calls };
}

test('estimates L2 execution, L1 upper bound, and operator fee using integer arithmetic', async () => {
  const { fetchImpl, calls } = mockFetch();
  const result = await estimateBaseTotalFee({ rpcUrl: 'https://base.example', transaction: TX, unsignedTxSizeBytes: 120, fetchImpl });
  assert.equal(result.chainId, '8453');
  assert.equal(result.gasLimit, '21000');
  assert.equal(result.l2ExecutionFeeWei, (21000n * (1_000_000_000n + 62_500_000n)).toString());
  assert.equal(result.l1FeeUpperBoundWei, '7000');
  assert.equal(result.operatorFeeWei, '900');
  assert.equal(result.estimatedTotalFeeUpperBoundWei, (21000n * 1_062_500_000n + 7900n).toString());
  const oracleCalls = calls.filter((call) => call.method === 'eth_call');
  assert.equal(oracleCalls.length, 2);
  assert.equal(oracleCalls[0].params[0].to.toLowerCase(), GAS_PRICE_ORACLE.toLowerCase());
  assert.equal(oracleCalls[0].params[0].data.slice(0, 10), '0xf1c7a58b');
  assert.equal(oracleCalls[1].params[0].data.slice(0, 10), '0x275aedd2');
});

test('accepts Base Sepolia', async () => {
  const { fetchImpl } = mockFetch({ eth_chainId: '0x14a34' });
  const result = await estimateBaseTotalFee({ rpcUrl: 'https://sepolia.example', transaction: TX, unsignedTxSizeBytes: 120, fetchImpl });
  assert.equal(result.chainId, '84532');
});

test('rejects non-Base networks before estimating gas', async () => {
  const { fetchImpl, calls } = mockFetch({ eth_chainId: '0x1' });
  await assert.rejects(() => estimateBaseTotalFee({ rpcUrl: 'https://rpc.example', transaction: TX, unsignedTxSizeBytes: 120, fetchImpl }), /Unsupported chain ID/);
  assert.equal(calls.length, 1);
});

test('rejects invalid transaction sizes', async () => {
  const { fetchImpl } = mockFetch();
  await assert.rejects(() => estimateBaseTotalFee({ rpcUrl: 'https://rpc.example', transaction: TX, unsignedTxSizeBytes: 0, fetchImpl }), /unsignedTxSizeBytes/);
});

test('rejects unsupported transaction fields', async () => {
  const { fetchImpl } = mockFetch();
  await assert.rejects(() => estimateBaseTotalFee({ rpcUrl: 'https://rpc.example', transaction: { ...TX, privateKey: 'secret' }, unsignedTxSizeBytes: 120, fetchImpl }), /Unsupported transaction field/);
});

test('rejects missing latest base fee rather than silently underquoting', async () => {
  const { fetchImpl } = mockFetch({ eth_getBlockByNumber: {} });
  await assert.rejects(() => estimateBaseTotalFee({ rpcUrl: 'https://rpc.example', transaction: TX, unsignedTxSizeBytes: 120, fetchImpl }), /latest block base fee/);
});

test('propagates JSON-RPC errors', async () => {
  const fetchImpl = async (_url, options) => {
    const request = JSON.parse(options.body);
    return { ok: true, json: async () => ({ jsonrpc: '2.0', id: request.id, error: { message: 'upstream unavailable' } }) };
  };
  await assert.rejects(() => estimateBaseTotalFee({ rpcUrl: 'https://rpc.example', transaction: TX, unsignedTxSizeBytes: 120, fetchImpl }), /upstream unavailable/);
});
