const SUPPORTED_CHAIN_IDS = new Set([8453n, 84532n]);
const APPROVE_SELECTOR = '0x095ea7b3';
const MAX_UINT256 = (1n << 256n) - 1n;

function normalizeAddress(value, label) {
  if (typeof value !== 'string' || !/^0x[0-9a-fA-F]{40}$/.test(value)) {
    throw new TypeError(`${label} must be a 20-byte hex address`);
  }
  return value.toLowerCase();
}

function encodeUint256(value, label) {
  let amount;
  try {
    if (typeof value === 'number' && !Number.isSafeInteger(value)) {
      throw new TypeError();
    }
    if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'bigint') {
      throw new TypeError();
    }
    if (typeof value === 'string' && !/^(0|[1-9][0-9]*)$/.test(value)) {
      throw new TypeError();
    }
    amount = BigInt(value);
  } catch {
    throw new TypeError(`${label} must be an integer value`);
  }
  if (amount < 0n || amount > MAX_UINT256) {
    throw new RangeError(`${label} must fit in uint256`);
  }
  return amount.toString(16).padStart(64, '0');
}

/**
 * Build an unsigned ERC-20 approve(address,uint256) transaction request.
 * This function performs no RPC or wallet operations.
 */
export function buildBaseErc20Approve({ chainId, tokenAddress, spenderAddress, amount }) {
  const chain = encodeUint256(chainId, 'chainId');
  const parsedChainId = BigInt(`0x${chain}`);
  if (!SUPPORTED_CHAIN_IDS.has(parsedChainId)) {
    throw new Error('Unsupported chain ID; expected Base Mainnet (8453) or Base Sepolia (84532)');
  }
  const token = normalizeAddress(tokenAddress, 'tokenAddress');
  const spender = normalizeAddress(spenderAddress, 'spenderAddress');
  const encodedAmount = encodeUint256(amount, 'amount');
  return {
    chainId: parsedChainId.toString(),
    to: token,
    value: '0x0',
    data: APPROVE_SELECTOR + spender.slice(2).padStart(64, '0') + encodedAmount,
    operation: 'unsigned-erc20-approve',
    warning: 'Review the token, spender, and allowance amount before signing. A nonzero allowance authorizes the spender to transfer up to that amount; use zero to revoke an existing allowance.',
  };
}

export { APPROVE_SELECTOR, MAX_UINT256 };
