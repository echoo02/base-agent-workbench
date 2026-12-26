const SUPPORTED_CHAIN_IDS = new Set([8453n, 84532n]);

function quantity(value, label) {
  if (typeof value !== 'string' || !/^0x(?:0|[1-9a-fA-F][0-9a-fA-F]*)$/.test(value)) {
    throw new Error(`Invalid ${label} quantity`);
  }
  return BigInt(value);
}

function positiveInteger(value, label, min, max) {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new RangeError(`${label} must be an integer from ${min} to ${max}`);
  }
  return value;
}

function scaleUp(value, basisPoints) {
  return (value * BigInt(basisPoints) + 9999n) / 10000n;
}

function median(values) {
  if (!values.length) throw new Error('Fee history contains no reward samples');
  const sorted = [...values].sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
  return sorted[Math.floor(sorted.length / 2)];
}

export async function quoteBaseEip1559Fees({
  rpcUrl,
  blockCount = 10,
  rewardPercentile = 50,
  baseFeeMultiplierBps = 20000,
  priorityFeeMultiplierBps = 12000,
  maxPriorityFeePerGasWei,
  fetchImpl = fetch,
}) {
  if (typeof rpcUrl !== 'string' || !/^https?:\/\//i.test(rpcUrl)) {
    throw new TypeError('rpcUrl must be an HTTP(S) URL');
  }
  positiveInteger(blockCount, 'blockCount', 1, 1024);
  positiveInteger(rewardPercentile, 'rewardPercentile', 0, 100);
  positiveInteger(baseFeeMultiplierBps, 'baseFeeMultiplierBps', 10000, 100000);
  positiveInteger(priorityFeeMultiplierBps, 'priorityFeeMultiplierBps', 10000, 100000);
  if (maxPriorityFeePerGasWei !== undefined &&
      (typeof maxPriorityFeePerGasWei !== 'bigint' || maxPriorityFeePerGasWei < 0n)) {
    throw new TypeError('maxPriorityFeePerGasWei must be a non-negative bigint');
  }

  let id = 0;
  async function rpc(method, params) {
    const requestId = ++id;
    const response = await fetchImpl(rpcUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: requestId, method, params }),
    });
    if (!response?.ok) throw new Error(`${method} HTTP request failed`);
    const payload = await response.json();
    if (!payload || payload.jsonrpc !== '2.0' || payload.id !== requestId) {
      throw new Error(`${method} returned an invalid JSON-RPC response`);
    }
    if (payload.error) throw new Error(`${method} failed: ${payload.error.message || 'JSON-RPC error'}`);
    if (!Object.hasOwn(payload, 'result')) throw new Error(`${method} response is missing result`);
    return payload.result;
  }

  const chainId = quantity(await rpc('eth_chainId', []), 'chain ID');
  if (!SUPPORTED_CHAIN_IDS.has(chainId)) {
    throw new Error(`Unsupported chain ID ${chainId}; expected Base Mainnet (8453) or Base Sepolia (84532)`);
  }

  const history = await rpc('eth_feeHistory', [
    `0x${blockCount.toString(16)}`,
    'latest',
    [rewardPercentile],
  ]);
  if (!history || !Array.isArray(history.baseFeePerGas) ||
      history.baseFeePerGas.length !== blockCount + 1 ||
      !Array.isArray(history.reward) || history.reward.length !== blockCount) {
    throw new Error('eth_feeHistory returned an invalid block or reward history');
  }

  const baseFees = history.baseFeePerGas.map((value) => quantity(value, 'base fee'));
  const rewards = history.reward.map((row) => {
    if (!Array.isArray(row) || row.length !== 1) throw new Error('eth_feeHistory returned an invalid reward row');
    return quantity(row[0], 'priority fee');
  });
  const nextBaseFee = baseFees[baseFees.length - 1];
  const observedPriorityFee = median(rewards);
  const scaledPriorityFee = scaleUp(observedPriorityFee, priorityFeeMultiplierBps);
  const suggestedPriorityFee = maxPriorityFeePerGasWei === undefined || scaledPriorityFee <= maxPriorityFeePerGasWei
    ? scaledPriorityFee
    : maxPriorityFeePerGasWei;
  const maxFeePerGas = scaleUp(nextBaseFee, baseFeeMultiplierBps) + suggestedPriorityFee;

  return {
    chainId: chainId.toString(),
    oldestBlock: quantity(history.oldestBlock, 'oldest block').toString(),
    sampledBlocks: blockCount,
    rewardPercentile,
    nextBaseFeePerGasWei: nextBaseFee.toString(),
    medianObservedPriorityFeePerGasWei: observedPriorityFee.toString(),
    maxPriorityFeePerGasWei: suggestedPriorityFee.toString(),
    maxFeePerGasWei: maxFeePerGas.toString(),
    caveat: 'Advisory quote only. Fee history is backward-looking; inclusion-time fees and provider policy may differ.',
  };
}
