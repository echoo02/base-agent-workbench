const APPROVE_SELECTOR = "095ea7b3";
const UINT256_MAX = (1n << 256n) - 1n;
const ZERO_ADDRESS = "0x" + "0".repeat(40);

function fail(message) { throw new TypeError(message); }

export function analyzeApprovalCalldata(calldata) {
  if (typeof calldata !== "string" || !/^0x[0-9a-fA-F]+$/.test(calldata)) fail("calldata must be a 0x-prefixed hexadecimal string");
  const data = calldata.slice(2);
  if (data.length !== 136) fail("calldata must contain exactly the approve(address,uint256) payload");
  if (data.slice(0, 8).toLowerCase() !== APPROVE_SELECTOR) fail("calldata is not an ERC-20 approve(address,uint256) call");
  const spenderWord = data.slice(8, 72);
  if (!/^0{24}[0-9a-fA-F]{40}$/.test(spenderWord)) fail("spender address is not canonically ABI-encoded");
  const spender = "0x" + spenderWord.slice(24).toLowerCase();
  const amount = BigInt("0x" + data.slice(72, 136));
  const warnings = [];
  if (spender === ZERO_ADDRESS) warnings.push({ code: "ZERO_SPENDER", severity: "high", message: "The approval targets the zero address." });
  if (amount === 0n) warnings.push({ code: "ZERO_ALLOWANCE", severity: "info", message: "This call sets the allowance to zero." });
  else if (amount === UINT256_MAX) warnings.push({ code: "UNLIMITED_ALLOWANCE", severity: "high", message: "This call grants the spender the maximum uint256 allowance." });
  return { method: "approve", spender, amount: amount.toString(), isZeroAllowance: amount === 0n, isUnlimitedAllowance: amount === UINT256_MAX, warnings };
}
