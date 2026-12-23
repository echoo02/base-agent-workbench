import test from "node:test";
import assert from "node:assert/strict";
import { parseRpcQuantity, formatRpcQuantity, normalizeRpcQuantity } from "./index.mjs";

test("parses canonical zero and ordinary quantities", () => {
  assert.equal(parseRpcQuantity("0x0"), 0n);
  assert.equal(parseRpcQuantity("0x2a"), 42n);
  assert.equal(parseRpcQuantity("0xFF"), 255n);
});

test("formats bigint values as minimal lowercase hex", () => {
  assert.equal(formatRpcQuantity(0n), "0x0");
  assert.equal(formatRpcQuantity(42n), "0x2a");
});

test("normalizes valid mixed-case quantities", () => {
  assert.equal(normalizeRpcQuantity("0x00"), "0x0");
});

test("rejects malformed and non-canonical input", () => {
  for (const value of ["42", "0X2a", "0x", "0x00", "0x01", "0x-1", " 0x1"]) {
    assert.throws(() => parseRpcQuantity(value), TypeError);
  }
});

test("enforces configured bit width", () => {
  assert.throws(() => parseRpcQuantity("0x100", { maxBits: 8 }), RangeError);
  assert.throws(() => formatRpcQuantity(256n, { maxBits: 8 }), RangeError);
});

test("rejects unsafe JavaScript number inputs", () => {
  assert.throws(() => formatRpcQuantity(42), TypeError);
  assert.throws(() => formatRpcQuantity(-1n), TypeError);
});

test("rejects invalid maxBits options", () => {
  assert.throws(() => parseRpcQuantity("0x1", { maxBits: 0 }), RangeError);
});
