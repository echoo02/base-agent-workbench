import test from "node:test";
import assert from "node:assert/strict";
import { decodeTransferCalldata } from "./index.mjs";

const recipient = "1234567890abcdef1234567890abcdef12345678";
const word = (value) => BigInt(value).toString(16).padStart(64, "0");
const calldata = (to = recipient, amount = 42n) =>
  `0xa9059cbb${to.padStart(64, "0")}${word(amount)}`;

test("decodes recipient and exact integer amount", () => {
  assert.deepEqual(decodeTransferCalldata(calldata()), {
    selector: "0xa9059cbb",
    recipient: `0x${recipient}`,
    amount: "42",
    isZeroAddress: false,
  });
});

test("preserves very large uint256 values exactly", () => {
  const max = (1n << 256n) - 1n;
  assert.equal(decodeTransferCalldata(calldata(recipient, max)).amount, max.toString());
});

test("accepts mixed-case hex and normalizes recipient", () => {
  assert.equal(decodeTransferCalldata(calldata().toUpperCase().replace("0X", "0x")).recipient, `0x${recipient}`);
});

test("identifies the zero address", () => {
  assert.equal(decodeTransferCalldata(calldata("0".repeat(40))).isZeroAddress, true);
});

test("rejects non-hex input", () => {
  assert.throws(() => decodeTransferCalldata("0xzz"), /hexadecimal/);
});

test("rejects a different function selector", () => {
  assert.throws(() => decodeTransferCalldata(`0x095ea7b3${recipient.padStart(64, "0")}${word(1n)}`), /selector/);
});

test("rejects truncated or trailing calldata", () => {
  assert.throws(() => decodeTransferCalldata(calldata().slice(0, -2)), /exactly/);
  assert.throws(() => decodeTransferCalldata(`${calldata()}00`), /exactly/);
});

test("rejects non-canonical address padding", () => {
  const malformed = `0xa9059cbb1${"0".repeat(23)}${recipient}${word(1n)}`;
  assert.throws(() => decodeTransferCalldata(malformed), /padding/);
});
