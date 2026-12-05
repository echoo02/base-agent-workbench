import { pathToFileURL } from "node:url";

const SELECTORS = { name: "06fdde03", symbol: "95d89b41", decimals: "313ce567" };

function validateAddress(value) {
  if (typeof value !== "string" || !/^0x[0-9a-f]{40}$/i.test(value)) {
    throw new TypeError("tokenAddress must be a 20-byte EVM address");
  }
  return value.toLowerCase();
}

function decodeUint256(value, label) {
  if (typeof value !== "string" || !/^0x[0-9a-f]{64}$/i.test(value)) {
    throw new Error(`Invalid ${label} response: expected a 32-byte ABI uint256`);
  }
  return BigInt(value);
}

function decodeBytes(hex, label) {
  if (typeof hex !== "string" || !/^0x(?:[0-9a-f]{2})*$/i.test(hex)) {
    throw new Error(`Invalid ${label} response: expected ABI-encoded bytes`);
  }
  return Uint8Array.from(hex.slice(2).match(/.{2}/g) ?? [], (byte) => Number.parseInt(byte, 16));
}

function decodeString(value, label) {
  const bytes = decodeBytes(value, label);
  // Some older ERC-20 contracts return name/symbol as bytes32 instead of string.
  if (bytes.length === 32) {
    const end = bytes.indexOf(0);
    const trimmed = end === -1 ? bytes : bytes.slice(0, end);
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(trimmed);
    } catch {
      throw new Error(`Invalid ${label} response: bytes32 is not valid UTF-8`);
    }
  }

  if (bytes.length < 64 || bytes.length % 32 !== 0) {
    throw new Error(`Invalid ${label} response: malformed ABI string`);
  }
  const readWord = (offset) => BigInt(`0x${Array.from(bytes.slice(offset, offset + 32), (b) => b.toString(16).padStart(2, "0")).join("")}`);
  const dataOffset = readWord(0);
  if (dataOffset > BigInt(Number.MAX_SAFE_INTEGER) || dataOffset % 32n !== 0n) {
    throw new Error(`Invalid ${label} response: invalid ABI offset`);
  }
  const start = Number(dataOffset);
  if (start + 32 > bytes.length) {
    throw new Error(`Invalid ${label} response: ABI offset is out of bounds`);
  }
  const length = readWord(start);
  if (length > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error(`Invalid ${label} response: string is too large`);
  }
  const size = Number(length);
  if (start + 32 + size > bytes.length) {
    throw new Error(`Invalid ${label} response: string data is truncated`);
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes.slice(start + 32, start + 32 + size));
  } catch {
    throw new Error(`Invalid ${label} response: string is not valid UTF-8`);
  }
}

async function rpcCall(fetchImpl, rpcUrl, method, params, id) {
  const response = await fetchImpl(rpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
  });
  if (!response.ok) {
    throw new Error(`RPC HTTP error: ${response.status} ${response.statusText ?? ""}`.trim());
  }
  const payload = await response.json();
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error(`RPC ${method} returned an invalid response`);
  }
  if (payload.error) {
    throw new Error(`RPC ${method} failed (${payload.error.code}): ${payload.error.message}`);
  }
  if (!Object.hasOwn(payload, "result")) {
    throw new Error(`RPC ${method} returned no result`);
  }
  return payload.result;
}

/**
 * Read standard ERC-20 name, symbol, and decimals metadata on Base.
 * This read-only helper does not access wallets or submit transactions.
 */
export async function readBaseTokenMetadata({
  rpcUrl,
  chainId,
  tokenAddress,
  fetchImpl = fetch,
} = {}) {
  if (typeof rpcUrl !== "string" || !/^https?:\/\//i.test(rpcUrl)) {
    throw new TypeError("rpcUrl must be an HTTP(S) URL");
  }
  const token = validateAddress(tokenAddress);
  const networkId = Number(chainId);
  if (![8453, 84532].includes(networkId)) {
    throw new TypeError("chainId must be 8453 (Base Mainnet) or 84532 (Base Sepolia)");
  }

  const expectedChainId = `0x${networkId.toString(16)}`;
  const actualChainId = await rpcCall(fetchImpl, rpcUrl, "eth_chainId", [], 1);
  if (String(actualChainId).toLowerCase() !== expectedChainId) {
    throw new Error(`Wrong network: expected chain ID ${expectedChainId}, received ${actualChainId}`);
  }

  const results = await Promise.all(Object.entries(SELECTORS).map(async ([field, selector], index) => {
    const result = await rpcCall(fetchImpl, rpcUrl, "eth_call", [
      { to: token, data: `0x${selector}` }, "latest",
    ], index + 2);
    return [field, result];
  }));
  const raw = Object.fromEntries(results);
  const decimalsValue = decodeUint256(raw.decimals, "decimals");
  if (decimalsValue > 255n) {
    throw new Error("Invalid decimals response: value exceeds uint8 range");
  }

  return {
    chainId: networkId,
    tokenAddress: token,
    name: decodeString(raw.name, "name"),
    symbol: decodeString(raw.symbol, "symbol"),
    decimals: Number(decimalsValue),
  };
}

async function main() {
  const [tokenAddress] = process.argv.slice(2);
  const rpcUrl = process.env.BASE_RPC_URL;
  const chainId = Number(process.env.BASE_CHAIN_ID);
  if (!rpcUrl || !chainId || !tokenAddress) {
    throw new Error("Usage: BASE_RPC_URL=<url> BASE_CHAIN_ID=8453 node index.mjs <TOKEN_ADDRESS>");
  }
  const metadata = await readBaseTokenMetadata({ rpcUrl, chainId, tokenAddress });
  console.log(JSON.stringify(metadata, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
