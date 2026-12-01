const GAS_PRICE_ORACLE = '0x420000000000000000000000000000000000000F';
const GET_L1_FEE_UPPER_BOUND = '0xf1c7a58b';
const GET_OPERATOR_FEE = '0x275aedd2';
const SUPPORTED_CHAIN_IDS = new Set([8453n, 84532n]);

function toQuantity(value, label) {
  if (typeof value !== 'string' || !/^0x[0-9a-fA-F]+$/.test(value)) {
    throw new Error(\`Invalid \${label} returned by RPC\`);
  }
  return BigInt(value);
}

function encodeUint256(value) {
  return value.toString(16).padStart(64, '0');
}

function decodeUint256(value, label) {
  if (typeof value !== 'string' || !/^0x[0-9a-fA-F]{64}$/.test(value)) {
    throw new Error(\`Invalid \${label} response from GasPriceOracle\`);
  }
  return BigInt(value);
}

function validateTransaction(transaction) {
  if (!transaction || typeof transaction !== 'object' || Array.isArray(transaction)) {
    throw new TypeError('transaction must be a JSON-RPC transaction object');
  }
  const allowed = new Set(['from', 'to', 'data', 'value', 'gas', 'gasPrice', 'maxFeePerGas', 'maxPriorityFeePerGas', 'nonce', 'type', 'accessList']);
  for (const key of Object.keys(transaction)) {
    if (!allowed.has(key)) throw new TypeError(\`Unsupported transaction field: \${key}\`);
  }
  if (transaction.from !== undefined && !/^0x[0-9a-fA-F]{40}$/.test(transaction.from)) {
    throw new TypeError('transaction.from must be a 20-byte hex address');
  }
  if (transaction.to !== undefined && !/^0x[0-9a-fA-F]{40}$/.test(transaction.to)) {
    throw new TypeError('transaction.to must be a 20-byte hex address');
  }
  if (transaction.data !== undefined && !/^0x(?:[0-9a-fA-F]{2})*$/.test(transaction.data)) {
    throw new TypeError('transaction.data must be even-length hex data');
  }
  return transaction;
}

export async function estimateBaseTotalFee({ rpcUrl, transaction, unsignedTxSizeBytes, fetchImpl = fetch }) {
  if (typeof rpcUrl !== 'string' || !/^https?:\/\//i.test(rpcUrl)) {
    throw new TypeError('rpcUrl must be an HTTP(S) URL');
  }
  validateTransaction(transaction);
  const txSize = typeof unsignedTxSizeBytes === 'bigint'
    ? unsignedTxSizeBytes
    : BigInt(unsignedTxSizeBytes);
  if (txSize <= 0n || txSize > 1_000_000n) {
    throw new RangeError('unsignedTxSizeBytes must be between 1 and 1000000');
  }

  let requestId = 0;
  async function rpc(method, params) {
    const id = ++requestId;
    const response = await fetchImpl(rpcUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
    });
    if (!response || !response.ok) throw new Error(\`\${method} HTTP request failed\`);
    const payload = await response.json();
    if (!payload || payload.jsonrpc !== '2.0' || payload.id !== id) {
      throw new Error(\`\${method} returned an invalid JSON-RPC response\`);
    }
    if (payload.error) throw new Error(\`\${method} failed: \${payload.error.message || 'JSON-RPC error'}\`);
    if (!Object.hasOwn(payload, 'result')) throw new Error(\`\${method} response is missing result\`);
    return payload.result;
  }

  const chainId = toQuantity(await rpc('eth_chainId', []), 'chain ID');
  if (!SUPPORTED_CHAIN_IDS.has(chainId)) {
    throw new Error(\`Unsupported chain ID \${chainId}; expected Base Mainnet (8453) or Base Sepolia (84532)\`);
  }

  const [gasLimitHex, block, priorityFeeHex] = await Promise.all([
    rpc('eth_estimateGas', [transaction]),
    rpc('eth_getBlockByNumber', ['latest', false]),
    rpc('eth_maxPriorityFeePerGas', []),
  ]);
  const gasLimit = toQuantity(gasLimitHex, 'gas estimate');
  const baseFee = toQuantity(block?.baseFeePerGas, 'latest block base fee');
  const priorityFee = toQuantity(priorityFeeHex, 'priority fee');

  const [l1FeeHex, operatorFeeHex] = await Promise.all([
    rpc('eth_call', [{
      to: GAS_PRICE_ORACLE,
      data: GET_L1_FEE_UPPER_BOUND + encodeUint256(txSize),
    }, 'latest']),
    rpc('eth_call', [{
      to: GAS_PRICE_ORACLE,
      data: GET_OPERATOR_FEE + encodeUint256(gasLimit),
    }, 'latest']),
  ]);

  const l1FeeUpperBound = decodeUint256(l1FeeHex, 'L1 fee upper bound');
  const operatorFee = decodeUint256(operatorFeeHex, 'operator fee');
  const l2GasPrice = baseFee + priorityFee;
  const l2ExecutionFee = gasLimit * l2GasPrice;
  const estimatedTotalFeeUpperBound = l2ExecutionFee + l1FeeUpperBound + operatorFee;

  return {
    chainId: chainId.toString(),
    gasLimit: gasLimit.toString(),
    baseFeePerGasWei: baseFee.toString(),
    priorityFeePerGasWei: priorityFee.toString(),
    l2GasPriceWei: l2GasPrice.toString(),
    l2ExecutionFeeWei: l2ExecutionFee.toString(),
    l1FeeUpperBoundWei: l1FeeUpperBound.toString(),
    operatorFeeWei: operatorFee.toString(),
    estimatedTotalFeeUpperBoundWei: estimatedTotalFeeUpperBound.toString(),
    caveat: 'Estimate only. L1 fee uses the supplied unsigned transaction size; actual signed size and inclusion-time fee parameters may differ.',
  };
}

export { GAS_PRICE_ORACLE };
