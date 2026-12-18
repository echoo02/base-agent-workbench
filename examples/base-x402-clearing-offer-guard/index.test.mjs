import test from "node:test";
import assert from "node:assert/strict";
import { inspectBaseX402ClearingOffer } from "./index.mjs";

const valid = {
  scheme: "clearing",
  price: "$0.00001",
  network: "eip155:84532",
  payTo: "0xa88c5F9A6BE2D5985D7EB395b1906583A4C0ada3",
};

test("accepts a Base Sepolia clearing offer with fractional-cent pricing", () => {
  const result = inspectBaseX402ClearingOffer(valid);
  assert.equal(result.valid, true);
  assert.equal(result.selected.priceMicros, "10");
  assert.equal(result.selected.network, "eip155:84532");
});

test("accepts an offer at the configured maximum", () => {
  assert.equal(inspectBaseX402ClearingOffer(valid, { maxPrice: "$0.00001" }).valid, true);
});

test("rejects an offer above the configured maximum", () => {
  const result = inspectBaseX402ClearingOffer(valid, { maxPrice: "$0.000009" });
  assert.equal(result.valid, false);
  assert.match(result.errors.join(" "), /configured maximum/);
});

test("rejects unsupported networks", () => {
  const result = inspectBaseX402ClearingOffer({ ...valid, network: "eip155:8453" });
  assert.equal(result.valid, false);
  assert.match(result.errors.join(" "), /Base Sepolia/);
});

test("rejects a different payment scheme", () => {
  assert.equal(inspectBaseX402ClearingOffer({ ...valid, scheme: "exact" }).valid, false);
});

test("rejects malformed recipient addresses", () => {
  assert.equal(inspectBaseX402ClearingOffer({ ...valid, payTo: "0x1234" }).valid, false);
});

test("rejects zero, negative, malformed, and over-precision prices", () => {
  for (const price of ["$0", "$-1", "0.01", "$01.00", "$0.0000001", 0.01]) {
    assert.equal(inspectBaseX402ClearingOffer({ ...valid, price }).valid, false, String(price));
  }
});

test("rejects malformed policy maximum", () => {
  assert.equal(inspectBaseX402ClearingOffer(valid, { maxPrice: "1.00" }).valid, false);
});

test("rejects non-object offers", () => {
  assert.equal(inspectBaseX402ClearingOffer(null).valid, false);
  assert.equal(inspectBaseX402ClearingOffer([]).valid, false);
});

test("uses exact integer arithmetic for one-micro-dollar prices", () => {
  const result = inspectBaseX402ClearingOffer({ ...valid, price: "$0.000001" });
  assert.equal(result.valid, true);
  assert.equal(result.selected.priceMicros, "1");
});
