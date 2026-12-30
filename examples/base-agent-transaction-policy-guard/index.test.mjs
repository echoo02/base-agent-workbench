import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateBaseTransactionPolicy } from './index.mjs';

const sender = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const recipient = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const policy = {
  chainId: 8453,
  allowedSenders: [sender],
  allowedRecipients: [recipient],
  allowedSelectors: ['0xa9059cbb', '0x'],
  maxValueWei: '1000000000000000',
  maxGasLimit: 200000n,
};
const transaction = { from: sender, to: recipient, data: '0xa9059cbb' + '0'.repeat(64), value: '0x0', gas: '0x5208' };

test('approves a transaction matching every explicit policy rule', () => {
  const result = evaluateBaseTransactionPolicy({ transaction, policy });
  assert.equal(result.approved, true);
  assert.equal(result.chainId, '8453');
  assert.deepEqual(result.failedChecks, []);
});

test('rejects a sender outside the allowlist', () => {
  const result = evaluateBaseTransactionPolicy({ transaction: { ...transaction, from: '0xcccccccccccccccccccccccccccccccccccccccc' }, policy });
  assert.equal(result.approved, false);
  assert.deepEqual(result.failedChecks, ['sender_allowed']);
});

test('rejects a recipient outside the allowlist', () => {
  const result = evaluateBaseTransactionPolicy({ transaction: { ...transaction, to: '0xcccccccccccccccccccccccccccccccccccccccc' }, policy });
  assert.ok(result.failedChecks.includes('recipient_allowed'));
});

test('rejects contract creation', () => {
  const result = evaluateBaseTransactionPolicy({ transaction: { from: sender, data: '0x', value: '0x0' }, policy });
  assert.ok(result.failedChecks.includes('recipient_allowed'));
});

test('rejects an unapproved calldata selector', () => {
  const result = evaluateBaseTransactionPolicy({ transaction: { ...transaction, data: '0xdeadbeef' }, policy });
  assert.ok(result.failedChecks.includes('selector_allowed'));
});

test('rejects native value above the configured cap', () => {
  const result = evaluateBaseTransactionPolicy({ transaction: { ...transaction, value: '0x38d7ea4c68001' }, policy });
  assert.ok(result.failedChecks.includes('native_value_within_limit'));
});

test('rejects a supplied gas limit above the configured cap', () => {
  const result = evaluateBaseTransactionPolicy({ transaction: { ...transaction, gas: '0x40000' }, policy });
  assert.ok(result.failedChecks.includes('gas_within_limit'));
});

test('supports Base Sepolia and empty calldata allowlist entry', () => {
  const result = evaluateBaseTransactionPolicy({
    transaction: { from: sender, to: recipient, data: '0x' },
    policy: { ...policy, chainId: '0x14a34', allowedSelectors: ['0x'] },
  });
  assert.equal(result.approved, true);
  assert.equal(result.chainId, '84532');
});

test('rejects unsupported chains and malformed policy configuration', () => {
  assert.throws(() => evaluateBaseTransactionPolicy({ transaction, policy: { ...policy, chainId: 1 } }), /Base Mainnet/);
  assert.throws(() => evaluateBaseTransactionPolicy({ transaction, policy: { ...policy, allowedSenders: [] } }), /allowedSenders/);
  assert.throws(() => evaluateBaseTransactionPolicy({ transaction, policy: { ...policy, allowedSelectors: ['0x1234'] } }), /allowedSelectors/);
});

test('rejects malformed transaction fields and quantities', () => {
  assert.throws(() => evaluateBaseTransactionPolicy({ transaction: { ...transaction, from: '0x1234' }, policy }), /transaction.from/);
  assert.throws(() => evaluateBaseTransactionPolicy({ transaction: { ...transaction, privateKey: 'secret' }, policy }), /Unsupported transaction field/);
  assert.throws(() => evaluateBaseTransactionPolicy({ transaction: { ...transaction, value: '-1' }, policy }), /non-negative integer/);
});
