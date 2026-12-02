import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBaseErc20Approve, APPROVE_SELECTOR, MAX_UINT256 } from './index.mjs';

const TOKEN = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const SPENDER = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';

test('encodes an unsigned approval for Base Mainnet', () => {
  const tx = buildBaseErc20Approve({ chainId: 8453, tokenAddress: TOKEN, spenderAddress: SPENDER, amount: '1000000' });
  assert.equal(tx.chainId, '8453');
  assert.equal(tx.to, TOKEN);
  assert.equal(tx.value, '0x0');
  assert.equal(tx.data.slice(0, 10), APPROVE_SELECTOR);
  assert.equal(tx.data.slice(10, 74), SPENDER.slice(2));
  assert.equal(BigInt(`0x${tx.data.slice(74)}`), 1000000n);
});

test('supports Base Sepolia and case-normalizes addresses', () => {
  const tx = buildBaseErc20Approve({ chainId: 84532n, tokenAddress: TOKEN.toUpperCase().replace('0X','0x'), spenderAddress: SPENDER, amount: 1n });
  assert.equal(tx.chainId, '84532');
  assert.equal(tx.to, TOKEN);
});

test('encodes zero allowance for revocation', () => {
  const tx = buildBaseErc20Approve({ chainId: 8453, tokenAddress: TOKEN, spenderAddress: SPENDER, amount: 0 });
  assert.equal(BigInt(`0x${tx.data.slice(74)}`), 0n);
});

test('supports maximum uint256 allowance', () => {
  const tx = buildBaseErc20Approve({ chainId: 8453, tokenAddress: TOKEN, spenderAddress: SPENDER, amount: MAX_UINT256 });
  assert.equal(BigInt(`0x${tx.data.slice(74)}`), MAX_UINT256);
});

test('rejects unsupported chain IDs', () => {
  assert.throws(() => buildBaseErc20Approve({ chainId: 1, tokenAddress: TOKEN, spenderAddress: SPENDER, amount: 1 }), /Unsupported chain ID/);
});

test('rejects invalid addresses', () => {
  assert.throws(() => buildBaseErc20Approve({ chainId: 8453, tokenAddress: '0x1234', spenderAddress: SPENDER, amount: 1 }), /tokenAddress/);
  assert.throws(() => buildBaseErc20Approve({ chainId: 8453, tokenAddress: TOKEN, spenderAddress: 'bad', amount: 1 }), /spenderAddress/);
});

test('rejects fractional, negative, malformed, and overflowing amounts', () => {
  for (const amount of [1.5, -1, '01', '1.2', MAX_UINT256 + 1n]) {
    assert.throws(() => buildBaseErc20Approve({ chainId: 8453, tokenAddress: TOKEN, spenderAddress: SPENDER, amount }));
  }
});
