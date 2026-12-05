import test from 'node:test';
import assert from 'node:assert/strict';
import { selectBaseX402Requirement } from './index.mjs';

const ASSET = '0x1111111111111111111111111111111111111111';
const RECIPIENT = '0x2222222222222222222222222222222222222222';
const OTHER = '0x3333333333333333333333333333333333333333';

const policy = {
  allowedNetworks: ['eip155:8453', 'eip155:84532'],
  allowedAssets: [ASSET],
  allowedRecipients: [RECIPIENT],
  maxAmountAtomicUnits: '2500000',
  maxTimeoutSeconds: 120,
};

function paymentRequired(overrides = {}) {
  return {
    x402Version: 2,
    resource: { url: 'https://api.example.com/data' },
    accepts: [{
      scheme: 'exact',
      network: 'eip155:8453',
      amount: '100000',
      asset: ASSET,
      payTo: RECIPIENT,
      maxTimeoutSeconds: 60,
      extra: { name: 'USDC', version: '2' },
    }],
    ...overrides,
  };
}

test('selects a compliant Base Mainnet x402 v2 exact requirement', () => {
  const result = selectBaseX402Requirement(paymentRequired(), policy);
  assert.equal(result.valid, true);
  assert.equal(result.requirement.network, 'eip155:8453');
  assert.equal(result.requirement.amount, '100000');
  assert.deepEqual(result.errors, []);
});

test('accepts Base Sepolia when explicitly allowed', () => {
  const payload = paymentRequired();
  payload.accepts[0].network = 'eip155:84532';
  assert.equal(selectBaseX402Requirement(payload, policy).valid, true);
});

test('rejects protocol versions other than v2', () => {
  const result = selectBaseX402Requirement(paymentRequired({ x402Version: 1 }), policy);
  assert.equal(result.valid, false);
  assert.match(result.errors[0], /version 2/);
});

test('rejects a network outside the configured allowlist', () => {
  const payload = paymentRequired();
  payload.accepts[0].network = 'eip155:1';
  assert.match(selectBaseX402Requirement(payload, policy).errors.join(' '), /network is not allowed/);
});

test('rejects an asset outside the configured allowlist', () => {
  const payload = paymentRequired();
  payload.accepts[0].asset = OTHER;
  assert.match(selectBaseX402Requirement(payload, policy).errors.join(' '), /asset is invalid or not allowed/);
});

test('matches EVM addresses case-insensitively', () => {
  const payload = paymentRequired();
  payload.accepts[0].payTo = RECIPIENT.toUpperCase().replace('0X', '0x');
  assert.equal(selectBaseX402Requirement(payload, policy).valid, true);
});

test('rejects an unapproved recipient', () => {
  const payload = paymentRequired();
  payload.accepts[0].payTo = OTHER;
  assert.match(selectBaseX402Requirement(payload, policy).errors.join(' '), /payTo is invalid or not allowed/);
});

test('rejects amounts above the configured atomic-unit cap', () => {
  const payload = paymentRequired();
  payload.accepts[0].amount = '2500001';
  assert.match(selectBaseX402Requirement(payload, policy).errors.join(' '), /amount exceeds/);
});

test('uses BigInt-safe amount comparison for very large values', () => {
  const payload = paymentRequired();
  payload.accepts[0].amount = '900719925474099300000';
  assert.match(selectBaseX402Requirement(payload, { ...policy, maxAmountAtomicUnits: '900719925474099299999' }).errors.join(' '), /amount exceeds/);
});

test('rejects malformed, zero, signed, and non-canonical amounts', () => {
  for (const amount of ['0', '-1', '+1', '01', '1.0', 100]) {
    const payload = paymentRequired();
    payload.accepts[0].amount = amount;
    assert.equal(selectBaseX402Requirement(payload, policy).valid, false, String(amount));
  }
});

test('rejects unsupported schemes and timeouts beyond policy', () => {
  const payload = paymentRequired();
  payload.accepts[0].scheme = 'upto';
  payload.accepts[0].maxTimeoutSeconds = 121;
  const errors = selectBaseX402Requirement(payload, policy).errors.join(' ');
  assert.match(errors, /scheme must be exact/);
  assert.match(errors, /exceeds policy limit/);
});

test('skips a rejected option and selects the next compliant option', () => {
  const payload = paymentRequired();
  payload.accepts.unshift({ ...payload.accepts[0], network: 'eip155:1' });
  assert.equal(selectBaseX402Requirement(payload, policy).requirement.network, 'eip155:8453');
});

test('rejects malformed resource URLs and empty accepts arrays', () => {
  assert.match(selectBaseX402Requirement(paymentRequired({
    resource: { url: 'javascript:alert(1)' },
  }), policy).errors.join(' '), /HTTP\(S\)/);
  assert.match(selectBaseX402Requirement(paymentRequired({ accepts: [] }), policy).errors.join(' '), /non-empty array/);
});

test('requires explicit non-empty policy allowlists', () => {
  assert.throws(() => selectBaseX402Requirement(paymentRequired(), {
    ...policy, allowedRecipients: [],
  }), /allowedRecipients/);
  assert.throws(() => selectBaseX402Requirement(paymentRequired(), {
    ...policy, allowedNetworks: [],
  }), /allowedNetworks/);
});
