const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const CHAINS = new Set([8453, 84532]);
const HEX = /^0x[0-9a-fA-F]*$/;
const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const TOPIC_ADDRESS = /^0x[0-9a-fA-F]{64}$/;

function fail(message) {
  throw new TypeError(message);
}

function normalizeAddress(value, name) {
  if (typeof value !== "string" || !ADDRESS.test(value)) fail(`${name} must be a 20-byte hex address`);
  return value.toLowerCase();
}

function parseQuantity(value, name) {
  if (typeof value !== "string" || !/^0x(?:0|[1-9a-fA-F][0-9a-fA-F]*)$/.test(value)) {
    fail(`${name} must be a canonical hex quantity`);
  }
  return BigInt(value);
}

function topicToAddress(topic, name) {
  if (typeof topic !== "string" || !TOPIC_ADDRESS.test(topic) || !/^0x0{24}/i.test(topic)) {
    fail(`${name} must be a 32-byte ABI-encoded address topic`);
  }
  return `0x${topic.slice(-40).toLowerCase()}`;
}

/**
 * Decode standard ERC-20 Transfer event logs returned by eth_getLogs or a receipt.
 * This is an offline decoder: it does not query RPC or verify receipt canonicality.
 */
export function decodeTransferLogs({ chainId, logs, tokenAddress, from, to } = {}) {
  if (!CHAINS.has(chainId)) fail("chainId must be Base Mainnet (8453) or Base Sepolia (84532)");
  if (!Array.isArray(logs)) fail("logs must be an array");

  const tokenFilter = tokenAddress === undefined ? undefined : normalizeAddress(tokenAddress, "tokenAddress");
  const fromFilter = from === undefined ? undefined : normalizeAddress(from, "from");
  const toFilter = to === undefined ? undefined : normalizeAddress(to, "to");
  const seen = new Set();
  const transfers = [];

  for (let index = 0; index < logs.length; index += 1) {
    const log = logs[index];
    if (!log || typeof log !== "object" || Array.isArray(log)) fail(`logs[${index}] must be an object`);
    if (typeof log.address !== "string" || !ADDRESS.test(log.address)) fail(`logs[${index}].address is invalid`);
    const contract = log.address.toLowerCase();
    if (tokenFilter && contract !== tokenFilter) continue;

    if (!Array.isArray(log.topics)) fail(`logs[${index}].topics must be an array`);
    if (typeof log.topics[0] !== "string" || log.topics[0].toLowerCase() !== TRANSFER_TOPIC) continue;
    if (log.topics.length !== 3) fail(`logs[${index}] Transfer event must have exactly three topics`);
    const sender = topicToAddress(log.topics[1], `logs[${index}].topics[1]`);
    const recipient = topicToAddress(log.topics[2], `logs[${index}].topics[2]`);
    if (typeof log.data !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(log.data)) {
      fail(`logs[${index}].data must contain one ABI-encoded uint256`);
    }

    const blockNumber = parseQuantity(log.blockNumber, `logs[${index}].blockNumber`);
    const logIndex = parseQuantity(log.logIndex, `logs[${index}].logIndex`);
    if (typeof log.transactionHash !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(log.transactionHash)) {
      fail(`logs[${index}].transactionHash must be 32-byte hex`);
    }
    if (typeof log.blockHash !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(log.blockHash)) {
      fail(`logs[${index}].blockHash must be 32-byte hex`);
    }
    if (log.removed !== undefined && typeof log.removed !== "boolean") fail(`logs[${index}].removed must be boolean`);

    const key = `${log.blockHash.toLowerCase()}:${log.transactionHash.toLowerCase()}:${logIndex}`;
    if (seen.has(key)) fail(`duplicate transfer log at index ${index}`);
    seen.add(key);

    if (fromFilter && sender !== fromFilter) continue;
    if (toFilter && recipient !== toFilter) continue;
    transfers.push({
      chainId,
      tokenAddress: contract,
      from: sender,
      to: recipient,
      amount: BigInt(log.data).toString(),
      blockNumber: blockNumber.toString(),
      blockHash: log.blockHash.toLowerCase(),
      transactionHash: log.transactionHash.toLowerCase(),
      logIndex: logIndex.toString(),
      removed: log.removed === true,
    });
  }

  return transfers;
}

export { TRANSFER_TOPIC };
