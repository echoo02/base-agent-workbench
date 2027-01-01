import test from "node:test";
import assert from "node:assert/strict";
import { planBaseErc20BatchPayout } from "./index.mjs";

const TOKEN = "0x1111111111111111111111111111111111111111";
const ALICE = "0x2222222222222222222222222222222222222222";
const BOB = "0x3333333333333333333333333333333333333333";

const base = {
  chainId: 8453,
  tokenAddress: TOKEN,
  decimals: 6,
  payments: [
    { recipientAddress: ALICE, amount: "12.5" },
    { recipientAddress: BOB, amount: "0.75" },
  ],
};

test("plans unsigned transfers and sums exact token base units", () => {
  const result = planBaseErc20BatchPayout(base);
  assert.equal(result.recipientCount, 2);
  assert.equal(result.totalRawAmount, "13250000");
  assert.equal(result.totalAmount, "13.25");
  assert.equal(result.transfers[0].data.slice(0, 10), "0xa9059cbb");
  assert.equal(result.transfers[0].value, "0x0");
  assert.equal(result.transfers[1].index, 1);
});

test("supports Base Sepolia", () => {
  const result = planBaseErc20BatchPayout({ ...base, chainId: 84532 });
  assert.equal(result.chainId, 84532);
});

test("rejects duplicate recipients case-insensitively", () => {
  assert.throws(() => planBaseErc20BatchPayout({
    ...base,
    payments: [
      { recipientAddress: ALICE, amount: "1" },
      { recipientAddress: ALICE.toUpperCase().replace("0X", "0x"), amount: "2" },
    ],
  }), /duplicate recipient/);
});

test("rejects empty payments", () => {
  assert.throws(() => planBaseErc20BatchPayout({ ...base, payments: [] }), /non-empty/);
});

test("enforces the recipient count limit", () => {
  assert.throws(() => planBaseErc20BatchPayout({
    ...base, maxRecipients: 1,
  }), /recipient limit/);
});

test("enforces an exact total amount ceiling", () => {
  assert.throws(() => planBaseErc20BatchPayout({
    ...base, maxTotalAmount: "13.249999",
  }), /maxTotalAmount/);
});

test("accepts a batch exactly at the total ceiling", () => {
  const result = planBaseErc20BatchPayout({ ...base, maxTotalAmount: "13.25" });
  assert.equal(result.totalAmount, "13.25");
});

test("rejects invalid chain IDs and token addresses", () => {
  assert.throws(() => planBaseErc20BatchPayout({ ...base, chainId: 1 }), /chainId/);
  assert.throws(() => planBaseErc20BatchPayout({ ...base, tokenAddress: "bad" }), /tokenAddress/);
});

test("rejects malformed payments and invalid amounts", () => {
  assert.throws(() => planBaseErc20BatchPayout({
    ...base, payments: [null],
  }), /must be an object/);
  assert.throws(() => planBaseErc20BatchPayout({
    ...base, payments: [{ recipientAddress: ALICE, amount: "1e3" }],
  }), /decimal string/);
});

test("validates the recipient limit configuration", () => {
  assert.throws(() => planBaseErc20BatchPayout({
    ...base, maxRecipients: 0,
  }), /positive safe integer/);
});
