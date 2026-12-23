import test from "node:test";
import assert from "node:assert/strict";
import { analyzeApprovalCalldata } from "./index.mjs";

const spender = "1234567890abcdef1234567890abcdef12345678";
const word = (value) => value.toString(16).padStart(64, "0");
const encode = (address, amount) => "0x095ea7b3" + address.toLowerCase().replace(/^0x/, "").padStart(64, "0") + word(amount);

test("decodes a finite approval without warnings", () => {
  const result = analyzeApprovalCalldata(encode(spender, 2500n));
  assert.equal(result.method, "approve");
  assert.equal(result.spender, "0x" + spender);
  assert.equal(result.amount, "2500");
  assert.equal(result.isUnlimitedAllowance, false);
  assert.deepEqual(result.warnings, []);
});

test("identifies maximum uint256 allowance", () => {
  const result = analyzeApprovalCalldata(encode(spender, (1n << 256n) - 1n));
  assert.equal(result.isUnlimitedAllowance, true);
  assert.equal(result.warnings[0].code, "UNLIMITED_ALLOWANCE");
  assert.equal(result.warnings[0].severity, "high");
});

test("identifies zero-allowance revocation", () => {
  const result = analyzeApprovalCalldata(encode(spender, 0n));
  assert.equal(result.isZeroAllowance, true);
  assert.equal(result.warnings[0].code, "ZERO_ALLOWANCE");
});

test("warns for zero-address spender", () => {
  const result = analyzeApprovalCalldata(encode("0".repeat(40), 1n));
  assert.equal(result.warnings[0].code, "ZERO_SPENDER");
});

test("rejects a different function selector", () => {
  assert.throws(() => analyzeApprovalCalldata("0x12345678" + "0".repeat(128)), /not an ERC-20 approve/);
});

test("rejects malformed ABI address padding", () => {
  const bad = "0x095ea7b3" + "1".repeat(24) + spender + word(1n);
  assert.throws(() => analyzeApprovalCalldata(bad), /canonically ABI-encoded/);
});

test("rejects truncated and oversized payloads", () => {
  assert.throws(() => analyzeApprovalCalldata("0x095ea7b3"), /exactly/);
  assert.throws(() => analyzeApprovalCalldata(encode(spender, 1n) + "00"), /exactly/);
});

test("rejects non-hex input", () => {
  assert.throws(() => analyzeApprovalCalldata("approve"), /hexadecimal/);
});
