const QUANTITY_PATTERN = /^0x(?:0|[1-9a-fA-F][0-9a-fA-F]*)$/;

export function parseRpcQuantity(value, { maxBits = 256 } = {}) {
  if (typeof value !== "string" || !QUANTITY_PATTERN.test(value)) {
    throw new TypeError("RPC quantity must be a canonical 0x-prefixed hex string");
  }
  if (!Number.isInteger(maxBits) || maxBits < 1) {
    throw new RangeError("maxBits must be a positive integer");
  }

  const parsed = BigInt(value);
  if (parsed >= (1n << BigInt(maxBits))) {
    throw new RangeError(`RPC quantity exceeds the configured ${maxBits}-bit limit`);
  }
  return parsed;
}

export function formatRpcQuantity(value, { maxBits = 256 } = {}) {
  if (typeof value !== "bigint" || value < 0n) {
    throw new TypeError("RPC quantity value must be a non-negative bigint");
  }
  if (!Number.isInteger(maxBits) || maxBits < 1) {
    throw new RangeError("maxBits must be a positive integer");
  }
  if (value >= (1n << BigInt(maxBits))) {
    throw new RangeError(`RPC quantity exceeds the configured ${maxBits}-bit limit`);
  }
  return `0x${value.toString(16)}`;
}

export function normalizeRpcQuantity(value, options = {}) {
  if (typeof value !== "string" || !/^0x[0-9a-fA-F]+$/.test(value)) {
    throw new TypeError("RPC quantity must be a 0x-prefixed hexadecimal string");
  }
  return formatRpcQuantity(BigInt(value), options);
}
