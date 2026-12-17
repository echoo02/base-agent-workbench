const BASE_NETWORKS = new Set(["eip155:8453", "eip155:84532"]);
const ADDRESS_PATTERN = /^0x[0-9a-fA-F]{40}$/;
const UINT_PATTERN = /^(0|[1-9][0-9]*)$/;

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * Inspect an x402 v2 PaymentRequired object and select the first acceptable
 * exact-payment option on Base Mainnet or Base Sepolia.
 *
 * This is a local policy/shape check, not signature verification or settlement.
 */
export function inspectBaseX402PaymentRequired(paymentRequired, options = {}) {
  const errors = [];
  if (!isRecord(paymentRequired)) {
    return { valid: false, errors: ["paymentRequired must be an object"] };
  }
  if (paymentRequired.x402Version !== 2) {
    errors.push("only x402 protocol version 2 is supported");
  }
  if (!isRecord(paymentRequired.resource) ||
      typeof paymentRequired.resource.url !== "string" ||
      !isHttpUrl(paymentRequired.resource.url)) {
    errors.push("resource.url must be a valid HTTP or HTTPS URL");
  }
  if (!Array.isArray(paymentRequired.accepts) || paymentRequired.accepts.length === 0) {
    errors.push("accepts must be a non-empty array");
  }
  if (errors.length) return { valid: false, errors };

  const allowedAssets = options.allowedAssets
    ? new Set(options.allowedAssets.map((asset) => asset.toLowerCase()))
    : null;
  const maxAmount = options.maxAmount === undefined ? null : options.maxAmount;
  if (maxAmount !== null && (typeof maxAmount !== "string" || !UINT_PATTERN.test(maxAmount))) {
    return { valid: false, errors: ["maxAmount must be a canonical unsigned integer string"] };
  }
  const maxTimeout = options.maxTimeoutSeconds;
  if (maxTimeout !== undefined && (!Number.isSafeInteger(maxTimeout) || maxTimeout <= 0)) {
    return { valid: false, errors: ["maxTimeoutSeconds policy must be a positive safe integer"] };
  }

  const rejected = [];
  for (let index = 0; index < paymentRequired.accepts.length; index += 1) {
    const requirement = paymentRequired.accepts[index];
    const problems = validateRequirement(requirement, { allowedAssets, maxAmount, maxTimeout });
    if (problems.length === 0) {
      return {
        valid: true,
        errors: [],
        selected: {
          index,
          scheme: requirement.scheme,
          network: requirement.network,
          amount: requirement.amount,
          asset: requirement.asset,
          payTo: requirement.payTo,
          maxTimeoutSeconds: requirement.maxTimeoutSeconds,
          extra: requirement.extra ?? undefined,
          resourceUrl: paymentRequired.resource.url,
        },
      };
    }
    rejected.push(...problems.map((problem) => `accepts[${index}]: ${problem}`));
  }
  return { valid: false, errors: rejected };
}

function validateRequirement(value, policy) {
  const errors = [];
  if (!isRecord(value)) return ["must be an object"];
  if (value.scheme !== "exact") errors.push("scheme must be exact");
  if (!BASE_NETWORKS.has(value.network)) errors.push("network must be Base Mainnet (eip155:8453) or Base Sepolia (eip155:84532)");
  if (typeof value.amount !== "string" || !UINT_PATTERN.test(value.amount) || BigInt(value.amount) <= 0n) {
    errors.push("amount must be a positive canonical integer string in atomic units");
  } else if (policy.maxAmount !== null && BigInt(value.amount) > BigInt(policy.maxAmount)) {
    errors.push("amount exceeds the configured maximum");
  }
  if (typeof value.asset !== "string" || !ADDRESS_PATTERN.test(value.asset)) {
    errors.push("asset must be an EVM token contract address");
  } else if (policy.allowedAssets && !policy.allowedAssets.has(value.asset.toLowerCase())) {
    errors.push("asset is not in the configured allowlist");
  }
  if (typeof value.payTo !== "string" || !ADDRESS_PATTERN.test(value.payTo)) {
    errors.push("payTo must be an EVM address");
  }
  if (!Number.isSafeInteger(value.maxTimeoutSeconds) || value.maxTimeoutSeconds <= 0) {
    errors.push("maxTimeoutSeconds must be a positive safe integer");
  } else if (policy.maxTimeout !== undefined && value.maxTimeoutSeconds > policy.maxTimeout) {
    errors.push("maxTimeoutSeconds exceeds the configured maximum");
  }
  if (value.extra !== undefined && !isRecord(value.extra)) {
    errors.push("extra must be an object when provided");
  }
  return errors;
}

function isHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}
