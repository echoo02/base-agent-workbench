import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateReplacementFees } from './index.mjs';

test('bumps both EIP-1559 fee fields by the default 12.5%', () => {
  const result = calculateReplacementFees({ maxFeePerGasWei: '1000', maxPriorityFeePerGasWei: '100' });
  assert.equal(result.maxFeePerGasWei, '1125');
  assert.equal(result.maxPriorityFeePerGasWei, '113');
  assert.equal(result.maxFeePerGasHex, '0x465');
  assert.equal(result.maxPriorityFeePerGasHex, '0x71');
});

test('rounds fractional wei requirements up', () => {
  const result = calculateReplacementFees({ maxFeePerGasWei: 1n, maxPriorityFeePerGasWei: 1n, bumpPercent: 10 });
  assert.equal(result.maxFeePerGasWei, '2');
  assert.equal(result.maxPriorityFeePerGasWei, '2');
});

test('enforces a minimum one-wei increase for zero-fee fields', () => {
  const result = calculateReplacementFees({ maxFeePerGasWei: '0', maxPriorityFeePerGasWei: '0' });
  assert.equal(result.maxFeePerGasWei, '1');
  assert.equal(result.maxPriorityFeePerGasWei, '1');
});

test('accepts hexadecimal quantities and bigint inputs', () => {
  const result = calculateReplacementFees({ maxFeePerGasWei: '0x3e8', maxPriorityFeePerGasWei: 100n, bumpPercent: 10 });
  assert.equal(result.maxFeePerGasWei, '1100');
  assert.equal(result.maxPriorityFeePerGasWei, '110');
});

test('keeps max fee at least as high as the bumped priority fee', () => {
  const result = calculateReplacementFees({ maxFeePerGasWei: '100', maxPriorityFeePerGasWei: '100', bumpPercent: 20 });
  assert.equal(result.maxFeePerGasWei, '120');
  assert.equal(result.maxPriorityFeePerGasWei, '120');
});

test('supports a caller-supplied minimum increment', () => {
  const result = calculateReplacementFees({
    maxFeePerGasWei: '100', maxPriorityFeePerGasWei: '10', bumpPercent: 1, minIncrementWei: 25n,
  });
  assert.equal(result.maxFeePerGasWei, '125');
  assert.equal(result.maxPriorityFeePerGasWei, '35');
});

test('rejects a priority fee greater than the original max fee', () => {
  assert.throws(() => calculateReplacementFees({
    maxFeePerGasWei: '10', maxPriorityFeePerGasWei: '11',
  }), /must be greater than or equal/);
});

test('rejects invalid fee values and bump percentages', () => {
  assert.throws(() => calculateReplacementFees({ maxFeePerGasWei: '-1', maxPriorityFeePerGasWei: '0' }), /cannot be negative/);
  assert.throws(() => calculateReplacementFees({
    maxFeePerGasWei: '100', maxPriorityFeePerGasWei: '10', bumpPercent: 0,
  }), /bumpPercent/);
  assert.throws(() => calculateReplacementFees({
    maxFeePerGasWei: '100', maxPriorityFeePerGasWei: '10', minIncrementWei: 0n,
  }), /minIncrementWei/);
});

test('preserves precision above Number.MAX_SAFE_INTEGER', () => {
  const result = calculateReplacementFees({
    maxFeePerGasWei: '9007199254740993', maxPriorityFeePerGasWei: '900719925474099', bumpPercent: 10,
  });
  assert.equal(result.maxFeePerGasWei, '9907919180215093');
  assert.equal(result.maxPriorityFeePerGasWei, '990791918021009');
});
