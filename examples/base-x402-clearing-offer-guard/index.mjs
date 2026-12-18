const BASE_SEPOLIA = "eip155:84532";
const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const PRICE = /^\$(0|[1-9][0-9]*)(?:\.([0-9]{1,6}))?$/;

function parseUsdMicros(value) {
  if (typeof value !== "string") return null;
  const match = PRICE.exec(value);
  if (!match) return null;
  const fraction = (match[2] ?? "").padEnd(6, "0");
  return BigInt(match[1]) * 1_000_000n + BigInt(fraction || "0");
}

/**
 * Validate a Base Sepolia x402 clearing offer before an agent selects it.
 * This checks advertised fields and caller policy only; it does not verify
 * operator deployment state, balances, signatures, or settlement.
 */
export function inspectBaseX402ClearingOffer(offer, options = {}) {
  const errors = [];
  if (offer === null || typeof offer !== "object" || Array.isArray(offer)) {
    return { valid: false, errors: ["offer must be an object"] };
  }
  if (offer.scheme !== "clearing") errors.push("scheme must be clearing");
  if (offer.network !== BASE_SEPOLIA) {
    errors.push("network must be Base Sepolia (eip155:84532)");
  }
  if (typeof offer.payTo !== "string" || !ADDRESS.test(offer.payTo)) {
    errors.push("payTo must be a valid EVM address");
  }

  const priceMicros = parseUsdMicros(offer.price);
  if (priceMicros === null || priceMicros <= 0n) {
    errors.push("price must be a positive USD string with at most six decimal places, such as $0.01");
  }

  let maxPriceMicros = null;
  if (options.maxPrice !== undefined) {
    maxPriceMicros = parseUsdMicros(options.maxPrice);
    if (maxPriceMicros === null || maxPriceMicros <= 0n) {
      errors.push("maxPrice policy must be a positive USD string with at most six decimal places");
    }
  }

  if (errors.length) return { valid: false, errors };
  if (maxPriceMicros !== null && priceMicros > maxPriceMicros) {
    return { valid: false, errors: ["price exceeds the configured maximum"] };
  }

  return {
    valid: true,
    errors: [],
    selected: {
      scheme: "clearing",
      network: BASE_SEPOLIA,
      price: offer.price,
      priceMicros: priceMicros.toString(),
      payTo: offer.payTo,
    },
  };
}
