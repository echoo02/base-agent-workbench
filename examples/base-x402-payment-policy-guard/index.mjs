const ADDRESS_PATTERN = /^0x[0-9a-fA-F]{40}$/;
const ATOMIC_AMOUNT_PATTERN = /^(0|[1-9][0-9]*)$/;

function normalizeAddressList(value, name) {
  if (!Array.isArray(value) || value.length === 0) {
    throw new TypeError(`${name} must be a non-empty array`);
  }
  for (const address of value) {
    if (typeof address !== 'string' || !ADDRESS_PATTERN.test(address)) {
      throw new TypeError(`${name} must contain valid EVM addresses`);
    }
  }
  return new Set(value.map((address) => address.toLowerCase()));
}

function parseAtomicAmount(value, name) {
  if (typeof value !== 'string' || !ATOMIC_AMOUNT_PATTERN.test(value)) {
    throw new TypeError(`${name} must be a canonical unsigned integer string`);
  }
  return BigInt(value);
}

function buildPolicy(policy) {
  if (!policy || typeof policy !== 'object' || Array.isArray(policy)) {
    throw new TypeError('policy must be an object');
  }
  if (!Array.isArray(policy.allowedNetworks) || policy.allowedNetworks.length === 0
      || policy.allowedNetworks.some((network) => typeof network !== 'string' || !/^eip155:[1-9][0-9]*$/.test(network))) {
    throw new TypeError('allowedNetworks must be a non-empty array of EVM CAIP-2 network identifiers');
  }

  const allowedAssets = normalizeAddressList(policy.allowedAssets, 'allowedAssets');
  const allowedRecipients = normalizeAddressList(policy.allowedRecipients, 'allowedRecipients');

  let maxAmount;
  if (policy.maxAmountAtomicUnits !== undefined) {
    maxAmount = parseAtomicAmount(policy.maxAmountAtomicUnits, 'maxAmountAtomicUnits');
  }
  if (policy.maxTimeoutSeconds !== undefined
      && (!Number.isSafeInteger(policy.maxTimeoutSeconds) || policy.maxTimeoutSeconds <= 0)) {
    throw new TypeError('maxTimeoutSeconds must be a positive safe integer');
  }

  return {
    allowedNetworks: new Set(policy.allowedNetworks),
    allowedAssets,
    allowedRecipients,
    maxAmount,
    maxTimeoutSeconds: policy.maxTimeoutSeconds,
  };
}

/**
 * Selects the first x402 v2 exact-scheme requirement that satisfies a caller's
 * explicit Base payment policy. This is a local policy check, not signature
 * verification, facilitator verification, or onchain settlement.
 */
export function selectBaseX402Requirement(paymentRequired, policy) {
  const rules = buildPolicy(policy);

  if (!paymentRequired || typeof paymentRequired !== 'object' || Array.isArray(paymentRequired)) {
    return { valid: false, requirement: null, errors: ['paymentRequired must be an object'] };
  }
  if (paymentRequired.x402Version !== 2) {
    return { valid: false, requirement: null, errors: ['Only x402 protocol version 2 is supported'] };
  }
  if (!paymentRequired.resource || typeof paymentRequired.resource !== 'object'
      || typeof paymentRequired.resource.url !== 'string') {
    return { valid: false, requirement: null, errors: ['resource.url is required'] };
  }
  try {
    const resourceUrl = new URL(paymentRequired.resource.url);
    if (!['http:', 'https:'].includes(resourceUrl.protocol)) throw new Error();
  } catch {
    return { valid: false, requirement: null, errors: ['resource.url must be an absolute HTTP(S) URL'] };
  }
  if (!Array.isArray(paymentRequired.accepts) || paymentRequired.accepts.length === 0) {
    return { valid: false, requirement: null, errors: ['accepts must be a non-empty array'] };
  }

  const rejected = [];
  for (let index = 0; index < paymentRequired.accepts.length; index += 1) {
    const requirement = paymentRequired.accepts[index];
    const errors = [];
    if (!requirement || typeof requirement !== 'object' || Array.isArray(requirement)) {
      rejected.push(`accepts[${index}] must be an object`);
      continue;
    }

    if (requirement.scheme !== 'exact') errors.push('scheme must be exact');
    if (typeof requirement.network !== 'string' || !rules.allowedNetworks.has(requirement.network)) {
      errors.push('network is not allowed by policy');
    }
    if (typeof requirement.asset !== 'string' || !ADDRESS_PATTERN.test(requirement.asset)
        || !rules.allowedAssets.has(requirement.asset.toLowerCase())) {
      errors.push('asset is invalid or not allowed by policy');
    }
    if (typeof requirement.payTo !== 'string' || !ADDRESS_PATTERN.test(requirement.payTo)
        || !rules.allowedRecipients.has(requirement.payTo.toLowerCase())) {
      errors.push('payTo is invalid or not allowed by policy');
    }

    let amount;
    try {
      amount = parseAtomicAmount(requirement.amount, 'amount');
      if (amount === 0n) errors.push('amount must be greater than zero');
      if (rules.maxAmount !== undefined && amount > rules.maxAmount) {
        errors.push('amount exceeds maxAmountAtomicUnits');
      }
    } catch {
      errors.push('amount must be a canonical unsigned integer string');
    }

    if (!Number.isSafeInteger(requirement.maxTimeoutSeconds) || requirement.maxTimeoutSeconds <= 0) {
      errors.push('maxTimeoutSeconds must be a positive safe integer');
    } else if (rules.maxTimeoutSeconds !== undefined
        && requirement.maxTimeoutSeconds > rules.maxTimeoutSeconds) {
      errors.push('maxTimeoutSeconds exceeds policy limit');
    }

    if (errors.length === 0) {
      return { valid: true, requirement, errors: [], resource: paymentRequired.resource };
    }
    rejected.push(...errors.map((error) => `accepts[${index}]: ${error}`));
  }

  return { valid: false, requirement: null, errors: rejected };
}
