import test from "node:test";
import assert from "node:assert/strict";
import { parseTokenAmount, formatTokenAmount } from "./index.mjs";

test("parses whole and fractional token amounts exactly", () => {
  assert.equal(parseTokenAmount("12", 6), 12_000_000n);
  assert.equal(parseTokenAmount("1.234567", 6), 1_234_567n);
  assert.equal(parseTokenAmount("0.000001", 6), 1n);
});

test("supports zero-decimal and eighteen-decimal tokens", () => {
  assert.equal(parseTokenAmount("42", 0), 42n);
  assert.equal(parseTokenAmount("1.000000000000000001", 18), 1_000_000_000_000_000_001n);
});

test("formats units without floating-point arithmetic", () => {
  assert.equal(formatTokenAmount(1_234_567n, 6), "1.234567");
  assert.equal(formatTokenAmount(1_000_000n, 6), "1");
  assert.equal(formatTokenAmount(0n, 18), "0");
});

test("can preserve fixed decimal precision", () => {
  assert.equal(formatTokenAmount(1_200_000n, 6, { trimTrailingZeros: false }), "1.200000");
  assert.equal(formatTokenAmount(0n, 3, { trimTrailingZeros: false }), "0.000");
});

test("rejects excess fractional precision rather than rounding", () => {
  assert.throws(() => parseTokenAmount("0.0000001", 6), RangeError);
  assert.throws(() => parseTokenAmount("1.234", 2), RangeError);
});

test("rejects signs, whitespace, exponent notation, and malformed decimals", () => {
  for (const value of ["-1", "+1", " 1", "1 ", "1e3", ".5", "1.", "01", "1..0"]) {
    assert.throws(() => parseTokenAmount(value, 18), TypeError);
  }
});

test("rejects invalid decimal configuration", () => {
  for (const decimals of [-1, 1.5, 256, "6"]) {
    assert.throws(() => parseTokenAmount("1", decimals), RangeError);
  }
});

test("rejects non-BigInt and negative unit values", () => {
  assert.throws(() => formatTokenAmount(1, 6), TypeError);
  assert.throws(() => formatTokenAmount(-1n, 6), TypeError);
});

test("rejects invalid formatting options", () => {
  assert.throws(() => formatTokenAmount(1n, 6, { trimTrailingZeros: "yes" }), TypeError);
});

test("round-trips representative token amounts", () => {
  for (const [amount, decimals] of [["123.456", 6], ["0.00000001", 8], ["9", 0], ["1000000.000001", 6]]) {
    assert.equal(formatTokenAmount(parseTokenAmount(amount, decimals), decimals), amount.replace(/(?:\.0+|(?<=\.[0-9]*?)0+)$/, "").replace(/\.$/, ""));
  }
});
