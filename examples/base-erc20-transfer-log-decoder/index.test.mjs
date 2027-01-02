import test from "node:test";
import assert from "node:assert/strict";
import { decodeTransferLogs, TRANSFER_TOPIC } from "./index.mjs";

const token = "0x1111111111111111111111111111111111111111";
const from = "0x2222222222222222222222222222222222222222";
const to = "0x3333333333333333333333333333333333333333";
const topic = (address) => `0x${"0".repeat(24)}${address.slice(2)}`;
const hash = (char) => `0x${char.repeat(64)}`;
const log = (overrides = {}) => ({
  address: token,
  topics: [TRANSFER_TOPIC, topic(from), topic(to)],
  data: `0x${(1250000n).toString(16).padStart(64, "0")}`,
  blockNumber: "0x10",
  blockHash: hash("a"),
  transactionHash: hash("b"),
  logIndex: "0x2",
  ...overrides,
});

test("decodes exact uint256 amounts and normalized addresses", () => {
  const [result] = decodeTransferLogs({ chainId: 8453, logs: [log()] });
  assert.equal(result.amount, "1250000");
  assert.equal(result.blockNumber, "16");
  assert.equal(result.logIndex, "2");
  assert.equal(result.from, from);
  assert.equal(result.to, to);
});

test("supports Base Sepolia", () => {
  assert.equal(decodeTransferLogs({ chainId: 84532, logs: [log()] }).length, 1);
});

test("filters by token, sender, and recipient", () => {
  assert.equal(decodeTransferLogs({ chainId: 8453, logs: [log()], tokenAddress: token, from, to }).length, 1);
  assert.equal(decodeTransferLogs({ chainId: 8453, logs: [log()], tokenAddress: from }).length, 0);
  assert.equal(decodeTransferLogs({ chainId: 8453, logs: [log()], from: token }).length, 0);
});

test("ignores non-Transfer event topics", () => {
  assert.deepEqual(decodeTransferLogs({ chainId: 8453, logs: [log({ topics: [hash("c")] })] }), []);
});

test("preserves removed-log status for reorg handling", () => {
  assert.equal(decodeTransferLogs({ chainId: 8453, logs: [log({ removed: true })] })[0].removed, true);
});

test("rejects unsupported chains and malformed inputs", () => {
  assert.throws(() => decodeTransferLogs({ chainId: 1, logs: [] }), /Base Mainnet/);
  assert.throws(() => decodeTransferLogs({ chainId: 8453, logs: {} }), /array/);
  assert.throws(() => decodeTransferLogs({ chainId: 8453, logs: [log({ data: "0x01" })] }), /uint256/);
  assert.throws(() => decodeTransferLogs({ chainId: 8453, logs: [log({ blockNumber: "16" })] }), /canonical hex quantity/);
});

test("rejects malformed indexed addresses and hashes", () => {
  assert.throws(() => decodeTransferLogs({ chainId: 8453, logs: [log({ topics: [TRANSFER_TOPIC, "0x1234", topic(to)] })] }), /32-byte/);
  assert.throws(() => decodeTransferLogs({ chainId: 8453, logs: [log({ transactionHash: "0x1234" })] }), /transactionHash/);
});

test("rejects duplicate log identities", () => {
  assert.throws(() => decodeTransferLogs({ chainId: 8453, logs: [log(), log()] }), /duplicate/);
});

test("ignores other event signatures before decoding their data", () => {
  const other = log({ topics: [hash("d")], data: "0x" });
  assert.deepEqual(decodeTransferLogs({ chainId: 8453, logs: [other] }), []);
});

test("does not confuse a zero-value transfer with a missing amount", () => {
  const [result] = decodeTransferLogs({ chainId: 8453, logs: [log({ data: `0x${"0".repeat(64)}` })] });
  assert.equal(result.amount, "0");
});
