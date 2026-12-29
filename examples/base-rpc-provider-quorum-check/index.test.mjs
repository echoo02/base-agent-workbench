import test from 'node:test';
import assert from 'node:assert/strict';
import { checkBaseRpcProviderQuorum } from './index.mjs';

const HASH_A = `0x${'a'.repeat(64)}`;
const HASH_B = `0x${'b'.repeat(64)}`;
function provider(name, { chain = '0x2105', head = '0x64', hash = HASH_A, fail } = {}) {
  return {
    name,
    async request(method, params) {
      if (fail) throw new Error(fail);
      if (method === 'eth_chainId') return chain;
      if (method === 'eth_blockNumber') return head;
      if (method === 'eth_getBlockByNumber') return { number: params[0], hash };
      throw new Error('unexpected method');
    },
  };
}

test('reaches quorum when providers agree at a shared block height', async () => {
  const result = await checkBaseRpcProviderQuorum([
    provider('rpc-a', { head: '0x65' }),
    provider('rpc-b', { head: '0x64' }),
    provider('rpc-c', { head: '0x66' }),
  ]);
  assert.equal(result.quorumReached, true);
  assert.equal(result.commonBlock.number, '100');
  assert.equal(result.providers.filter((item) => item.status === 'agreeing').length, 3);
});

test('detects a provider reporting a different block hash', async () => {
  const result = await checkBaseRpcProviderQuorum([
    provider('rpc-a'),
    provider('rpc-b'),
    provider('rpc-c', { hash: HASH_B }),
  ]);
  assert.equal(result.quorumReached, true);
  assert.equal(result.providers.find((item) => item.name === 'rpc-c').status, 'hash-mismatch');
});

test('fails quorum when no hash group reaches the threshold', async () => {
  const result = await checkBaseRpcProviderQuorum([
    provider('rpc-a', { hash: HASH_A }),
    provider('rpc-b', { hash: HASH_B }),
    provider('rpc-c', { hash: `0x${'c'.repeat(64)}` }),
  ]);
  assert.equal(result.quorumReached, false);
  assert.equal(result.commonBlock, null);
});

test('excludes providers on the wrong chain', async () => {
  const result = await checkBaseRpcProviderQuorum([
    provider('base-a'),
    provider('ethereum', { chain: '0x1' }),
    provider('base-b'),
  ]);
  assert.equal(result.quorumReached, true);
  assert.equal(result.providers.find((item) => item.name === 'ethereum').status, 'wrong-chain');
});

test('marks providers outside the configured head lag as lagging', async () => {
  const result = await checkBaseRpcProviderQuorum([
    provider('current-a', { head: '0x70' }),
    provider('current-b', { head: '0x70' }),
    provider('stale', { head: '0x60' }),
  ], { maxHeadLag: 2n });
  assert.equal(result.quorumReached, true);
  assert.equal(result.providers.find((item) => item.name === 'stale').status, 'lagging');
});

test('keeps probing when one provider is unavailable', async () => {
  const result = await checkBaseRpcProviderQuorum([
    provider('offline', { fail: 'timeout' }),
    provider('rpc-a'),
    provider('rpc-b'),
  ]);
  assert.equal(result.quorumReached, true);
  assert.equal(result.providers.find((item) => item.name === 'offline').status, 'unavailable');
});

test('returns no quorum when every provider is on the wrong chain', async () => {
  const result = await checkBaseRpcProviderQuorum([
    provider('one', { chain: '0x1' }),
    provider('two', { chain: '0x89' }),
  ]);
  assert.equal(result.quorumReached, false);
  assert.equal(result.commonBlock, null);
});

test('validates provider configuration and malformed block data', async () => {
  await assert.rejects(checkBaseRpcProviderQuorum([]), /non-empty array/);
  await assert.rejects(checkBaseRpcProviderQuorum([provider('one')], { minAgreeing: 2 }), /provider count/);
  assert.throws(() => checkBaseRpcProviderQuorum([provider('same'), provider('same')]), /Duplicate provider/);
  const malformed = provider('bad');
  malformed.request = async (method) => method === 'eth_chainId' ? '0x2105' :
    method === 'eth_blockNumber' ? '0x64' : { number: '0x64', hash: '0x1234' };
  const result = await checkBaseRpcProviderQuorum([malformed], { minAgreeing: 1 });
  assert.equal(result.quorumReached, false);
  assert.equal(result.providers[0].status, 'unavailable');
});

test('supports Base Sepolia when explicitly configured', async () => {
  const result = await checkBaseRpcProviderQuorum([
    provider('sepolia-a', { chain: '0x14a34' }),
    provider('sepolia-b', { chain: '0x14a34' }),
  ], { expectedChainId: 84532n });
  assert.equal(result.quorumReached, true);
  assert.equal(result.expectedChainId, '84532');
});
