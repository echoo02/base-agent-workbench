const BASE_CHAIN_IDS = new Set(['8453', '84532']);

function quantity(value, label) {
  try {
    if (typeof value === 'bigint') {
      if (value < 0n) throw new Error();
      return value;
    }
    if (typeof value === 'number') {
      if (!Number.isSafeInteger(value) || value < 0) throw new Error();
      return BigInt(value);
    }
    if (typeof value === 'string' && (/^(0|[1-9][0-9]*)$/.test(value) || /^0x[0-9a-fA-F]+$/.test(value))) {
      const parsed = BigInt(value);
      if (parsed < 0n) throw new Error();
      return parsed;
    }
  } catch {}
  throw new TypeError(`${label} must be a non-negative integer quantity`);
}

function addressList(value, label) {
  if (!Array.isArray(value) || value.length === 0 || value.some((item) => typeof item !== 'string' || !/^0x[0-9a-fA-F]{40}$/.test(item))) {
    throw new TypeError(`${label} must be a non-empty array of 20-byte addresses`);
  }
  return new Set(value.map((item) => item.toLowerCase()));
}

function selectorList(value) {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string' || !/^0x(?:[0-9a-fA-F]{8})?$/.test(item))) {
    throw new TypeError('allowedSelectors must be an array of 4-byte function selectors (or 0x for empty calldata)');
  }
  return new Set(value.map((item) => item.toLowerCase()));
}

/**
 * Evaluate an unsigned Base transaction against an explicit agent authorization policy.
 * This is a local policy check only: it never signs or broadcasts.
 */
export function evaluateBaseTransactionPolicy({ transaction, policy }) {
  if (!transaction || typeof transaction !== 'object' || Array.isArray(transaction)) {
    throw new TypeError('transaction must be an object');
  }
  if (!policy || typeof policy !== 'object' || Array.isArray(policy)) {
    throw new TypeError('policy must be an object');
  }

  const allowedFields = new Set(['from', 'to', 'data', 'value', 'gas']);
  for (const key of Object.keys(transaction)) {
    if (!allowedFields.has(key)) throw new TypeError(`Unsupported transaction field: ${key}`);
  }
  if (typeof transaction.from !== 'string' || !/^0x[0-9a-fA-F]{40}$/.test(transaction.from)) {
    throw new TypeError('transaction.from must be a 20-byte address');
  }
  if (transaction.to !== undefined && (typeof transaction.to !== 'string' || !/^0x[0-9a-fA-F]{40}$/.test(transaction.to))) {
    throw new TypeError('transaction.to must be a 20-byte address');
  }
  if (transaction.data !== undefined && (typeof transaction.data !== 'string' || !/^0x(?:[0-9a-fA-F]{2})*$/.test(transaction.data))) {
    throw new TypeError('transaction.data must be even-length hex data');
  }

  const chainId = quantity(policy.chainId, 'policy.chainId');
  if (!BASE_CHAIN_IDS.has(chainId.toString())) throw new RangeError('policy.chainId must be Base Mainnet (8453) or Base Sepolia (84532)');
  const senders = addressList(policy.allowedSenders, 'allowedSenders');
  const recipients = addressList(policy.allowedRecipients, 'allowedRecipients');
  const selectors = selectorList(policy.allowedSelectors ?? []);
  const maxValue = quantity(policy.maxValueWei, 'policy.maxValueWei');
  const maxGas = quantity(policy.maxGasLimit, 'policy.maxGasLimit');

  const value = quantity(transaction.value ?? '0x0', 'transaction.value');
  const gas = transaction.gas === undefined ? null : quantity(transaction.gas, 'transaction.gas');
  const data = transaction.data ?? '0x';
  const selector = data.length >= 10 ? data.slice(0, 10).toLowerCase() : data.toLowerCase();
  const checks = [
    { name: 'sender_allowed', passed: senders.has(transaction.from.toLowerCase()), detail: 'Sender must be in allowedSenders.' },
    { name: 'recipient_allowed', passed: transaction.to !== undefined && recipients.has(transaction.to.toLowerCase()), detail: 'Contract creation is not permitted; recipient must be in allowedRecipients.' },
    { name: 'selector_allowed', passed: selectors.has(selector), detail: 'Calldata selector must be explicitly listed in allowedSelectors.' },
    { name: 'native_value_within_limit', passed: value <= maxValue, detail: 'Native value must not exceed maxValueWei.' },
    { name: 'gas_within_limit', passed: gas === null || gas <= maxGas, detail: 'If supplied, gas must not exceed maxGasLimit.' },
  ];

  return {
    approved: checks.every((check) => check.passed),
    chainId: chainId.toString(),
    transaction: {
      from: transaction.from,
      to: transaction.to ?? null,
      selector,
      valueWei: value.toString(),
      gasLimit: gas?.toString() ?? null,
    },
    checks,
    failedChecks: checks.filter((check) => !check.passed).map((check) => check.name),
    caveat: 'Policy evaluation only. Re-check the exact transaction and current policy before signing; this helper does not simulate, sign, or submit.',
  };
}
