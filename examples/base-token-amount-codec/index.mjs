function validateDecimals(decimals) {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 255) {
    throw new RangeError("decimals must be an integer between 0 and 255");
  }
}

export function parseTokenAmount(value, decimals) {
  validateDecimals(decimals);
  if (typeof value !== "string" || !/^(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/.test(value)) {
    throw new TypeError("token amount must be a non-negative decimal string without exponent notation");
  }

  const [whole, fraction = ""] = value.split(".");
  if (fraction.length > decimals) {
    throw new RangeError(`token amount has more than ${decimals} fractional digits`);
  }

  const scale = 10n ** BigInt(decimals);
  const fractionalUnits = fraction.length === 0
    ? 0n
    : BigInt(fraction.padEnd(decimals, "0"));
  return BigInt(whole) * scale + fractionalUnits;
}

export function formatTokenAmount(units, decimals, { trimTrailingZeros = true } = {}) {
  validateDecimals(decimals);
  if (typeof units !== "bigint" || units < 0n) {
    throw new TypeError("token units must be a non-negative bigint");
  }
  if (typeof trimTrailingZeros !== "boolean") {
    throw new TypeError("trimTrailingZeros must be a boolean");
  }
  if (decimals === 0) return units.toString();

  const scale = 10n ** BigInt(decimals);
  const whole = units / scale;
  let fraction = (units % scale).toString().padStart(decimals, "0");
  if (trimTrailingZeros) fraction = fraction.replace(/0+$/, "");
  return fraction.length === 0 ? whole.toString() : `${whole}.${fraction}`;
}
