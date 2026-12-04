function parseWei(value, label) {
  let parsed;
  if (typeof value === 'bigint') {
    parsed = value;
  } else if (typeof value === 'string' && (/^(0|[1-9][0-9]*)$/.test(value) || /^0x[0-9a-fA-F]+$/.test(value))) {
    parsed = BigInt(value);
  } else {
    throw new TypeError(\`\${label} must be a bigint, decimal wei string, or 0x-prefixed hex quantity\`);
  }
  if (parsed < 0n) throw new RangeError(\`\${label} cannot be negative\`);
  return parsed;
}

function ceilDivide(numerator, denominator) {
  return (numerator + denominator - 1n) / denominator;
}

function toRpcQuantity(value) {
  return \`0x\${value.toString(16)}\`;
}

/**
 * Calculate EIP-1559 fee fields for a replacement transaction.
 * This is a local calculation only; it does not submit a transaction.
 */
export function calculateReplacementFees({
  maxFeePerGasWei,
  maxPriorityFeePerGasWei,
  bumpPercent = 12.5,
  minIncrementWei = 1n,
}) {
  const oldMaxFee = parseWei(maxFeePerGasWei, 'maxFeePerGasWei');
  const oldPriorityFee = parseWei(maxPriorityFeePerGasWei, 'maxPriorityFeePerGasWei');
  const minIncrement = parseWei(minIncrementWei, 'minIncrementWei');

  if (oldMaxFee < oldPriorityFee) {
    throw new RangeError('maxFeePerGasWei must be greater than or equal to maxPriorityFeePerGasWei');
  }
  if (minIncrement < 1n) throw new RangeError('minIncrementWei must be at least 1 wei');
  if (typeof bumpPercent !== 'number' || !Number.isFinite(bumpPercent) || bumpPercent <= 0 || bumpPercent > 100) {
    throw new RangeError('bumpPercent must be a finite number greater than 0 and at most 100');
  }

  // Convert the percentage to basis points; all fee arithmetic below is BigInt.
  const bumpBps = BigInt(Math.ceil(bumpPercent * 100));
  const denominator = 10_000n;
  const multiplier = denominator + bumpBps;

  function bumped(value) {
    const percentageMinimum = ceilDivide(value * multiplier, denominator);
    const incrementMinimum = value + minIncrement;
    return percentageMinimum > incrementMinimum ? percentageMinimum : incrementMinimum;
  }

  const nextPriorityFee = bumped(oldPriorityFee);
  const nextMaxFeeCandidate = bumped(oldMaxFee);
  const nextMaxFee = nextMaxFeeCandidate > nextPriorityFee ? nextMaxFeeCandidate : nextPriorityFee;

  return {
    bumpPercent,
    maxFeePerGasWei: nextMaxFee.toString(),
    maxPriorityFeePerGasWei: nextPriorityFee.toString(),
    maxFeePerGasHex: toRpcQuantity(nextMaxFee),
    maxPriorityFeePerGasHex: toRpcQuantity(nextPriorityFee),
    note: 'Suggested replacement values only. Mempool replacement rules vary by client and provider; acceptance is not guaranteed.',
  };
}
