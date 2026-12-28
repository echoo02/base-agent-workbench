import test from 'node:test';
import assert from 'node:assert/strict';
import { createBaseRpcReadCache } from './index.mjs';

test('caches a read at a specific block and returns isolated copies', async () => {
  const cache = createBaseRpcReadCache();
  let calls = 0;
  const fetchRpc = async () => ({ balance: ++calls });
  const request = { method: 'eth_getBalance', params: ['0xabc', '0x64'] };
  const first = await cache.read(request, fetchRpc);
  first.balance = 999;
  const second = await cache.read(request, fetchRpc);
  assert.deepEqual(second, { balance: 1 });
  assert.equal(calls, 1);
});

test('does not cache latest or pending block reads', async () => {
  const cache = createBaseRpcReadCache();
  let calls = 0;
  const fetchRpc = async () => ++calls;
  await cache.read({ method: 'eth_getBalance', params: ['0xabc', 'latest'] }, fetchRpc);
  await cache.read({ method: 'eth_getBalance', params: ['0xabc', 'latest'] }, fetchRpc);
  await cache.read({ method: 'eth_getTransactionCount', params: ['0xabc', 'pending'] }, fetchRpc);
  assert.equal(calls, 3);
  assert.equal(cache.size, 0);
});

test('does not cache non-allowlisted or write methods', async () => {
  const cache = createBaseRpcReadCache();
  let calls = 0;
  const fetchRpc = async () => ++calls;
  const request = { method: 'eth_sendRawTransaction', params: ['0xdead'] };
  await cache.read(request, fetchRpc);
  await cache.read(request, fetchRpc);
  assert.equal(calls, 2);
  assert.equal(cache.size, 0);
});

test('caches eth_call only when pinned to a block quantity', async () => {
  const cache = createBaseRpcReadCache();
  let calls = 0;
  const fetchRpc = async () => ++calls;
  const pinned = { method: 'eth_call', params: [{ to: '0xabc', data: '0x' }, '0x20'] };
  await cache.read(pinned, fetchRpc);
  await cache.read(pinned, fetchRpc);
  assert.equal(calls, 1);
});

test('supports EIP-1898 block-hash references', async () => {
  const cache = createBaseRpcReadCache();
  let calls = 0;
  const fetchRpc = async () => ++calls;
  const request = {
    method: 'eth_getBalance',
    params: ['0xabc', { blockHash: `0x${'a'.repeat(64)}`, requireCanonical: true }],
  };
  await cache.read(request, fetchRpc);
  await cache.read(request, fetchRpc);
  assert.equal(calls, 1);
});

test('expires entries according to the injected clock', async () => {
  let time = 100;
  let calls = 0;
  const cache = createBaseRpcReadCache({ ttlMs: 50, now: () => time });
  const request = { method: 'eth_getCode', params: ['0xabc', '0x10'] };
  const fetchRpc = async () => ++calls;
  await cache.read(request, fetchRpc);
  time = 149;
  await cache.read(request, fetchRpc);
  time = 150;
  await cache.read(request, fetchRpc);
  assert.equal(calls, 2);
});

test('evicts least recently used entries when capacity is reached', async () => {
  const cache = createBaseRpcReadCache({ maxEntries: 2 });
  let calls = 0;
  const fetchRpc = async () => ++calls;
  const a = { method: 'eth_getCode', params: ['0xa', '0x1'] };
  const b = { method: 'eth_getCode', params: ['0xb', '0x1'] };
  const c = { method: 'eth_getCode', params: ['0xc', '0x1'] };
  await cache.read(a, fetchRpc);
  await cache.read(b, fetchRpc);
  await cache.read(a, fetchRpc); // refresh A as most recently used
  await cache.read(c, fetchRpc); // evicts B
  await cache.read(a, fetchRpc);
  await cache.read(b, fetchRpc);
  assert.equal(calls, 4);
  assert.equal(cache.size, 2);
});

test('clear removes cached values', async () => {
  const cache = createBaseRpcReadCache();
  let calls = 0;
  const request = { method: 'eth_getBlockByNumber', params: ['0x2a', false] };
  const fetchRpc = async () => ++calls;
  await cache.read(request, fetchRpc);
  cache.clear();
  await cache.read(request, fetchRpc);
  assert.equal(calls, 2);
  assert.equal(cache.size, 1);
});

test('validates cache configuration and request inputs', async () => {
  assert.throws(() => createBaseRpcReadCache({ maxEntries: 0 }), /maxEntries/);
  assert.throws(() => createBaseRpcReadCache({ ttlMs: 0 }), /ttlMs/);
  const cache = createBaseRpcReadCache();
  await assert.rejects(cache.read({}, async () => null), /method and params/);
  await assert.rejects(cache.read({ method: 'eth_getBalance', params: [] }, null), /fetchRpc/);
});

test('does not store undefined provider responses', async () => {
  const cache = createBaseRpcReadCache();
  let calls = 0;
  const request = { method: 'eth_getBalance', params: ['0xabc', '0x1'] };
  const fetchRpc = async () => { calls++; return undefined; };
  await cache.read(request, fetchRpc);
  await cache.read(request, fetchRpc);
  assert.equal(calls, 2);
  assert.equal(cache.size, 0);
});
