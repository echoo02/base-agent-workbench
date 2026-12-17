import test from "node:test";
import assert from "node:assert/strict";
import { inspectBaseX402PaymentRequired } from "./index.mjs";

const token = "0x036cbd53842c5426634e7929541ec2318f3dcf7e";
const recipient = "0x209693bc6afc0c5328ba36faf03c514ef312287c";

function requirement(overrides = {}) {
  return {
    scheme: "exact",
    network: "eip155:84532",
    amount: "10000",
    asset: token,
    payTo: recipient,
    maxTimeoutSeconds: 60,
    extra: { name: "USDC", version: "2" },
    ...overrides,
  };
}

function challenge(accepts = [requirement()], overrides = {}) {
  return {
    x402Version: 2,
    resource: { url: "https://api.example.com/data" },
    accepts,
    ...overrides,
  };
}

test("selects a valid Base Sepolia exact payment", () => {
  const result = inspectBaseX402PaymentRequired(challenge());
  assert.equal(result.valid, true);
  assert.equal(result.selected.network, "eip155:84532");
  assert.equal(result.selected.amount, "10000");
  assert.equal(result.selected.index, 0);
});

test("accepts Base Mainnet", () => {
  assert.equal(inspectBaseX402PaymentRequired(challenge([
    requirement({ network: "eip155:8453" }),
  ])).valid, true);
});

test("skips unsupported options and selects a later Base option", () => {
  const result = inspectBaseX402PaymentRequired(challenge([
    requirement({ network: "eip155:1" }),
    requirement({ network: "eip155:8453" }),
  ]));
  assert.equal(result.valid, true);
  assert.equal(result.selected.index, 1);
});

test("rejects x402 v1", () => {
  const result = inspectBaseX402PaymentRequired(challenge(undefined, { x402Version: 1 }));
  assert.equal(result.valid, false);
  assert.match(result.errors.join(" "), /version 2/);
});

test("rejects a non-HTTP resource URL", () => {
  const result = inspectBaseX402PaymentRequired(challenge(undefined, {
    resource: { url: "javascript:alert(1)" },
  }));
  assert.equal(result.valid, false);
  assert.match(result.errors.join(" "), /HTTP or HTTPS/);
});

test("rejects empty accepts", () => {
  assert.equal(inspectBaseX402PaymentRequired(challenge([])).valid, false);
});

test("rejects malformed or zero atomic amount", () => {
  for (const amount of ["0", "-1", "1.5", "01", 100]) {
    const result = inspectBaseX402PaymentRequired(challenge([
      requirement({ amount }),
    ]));
    assert.equal(result.valid, false, String(amount));
  }
});

test("enforces token allowlist and amount ceiling", () => {
  assert.equal(inspectBaseX402PaymentRequired(challenge(), {
    allowedAssets: ["0x0000000000000000000000000000000000000001"],
  }).valid, false);
  assert.equal(inspectBaseX402PaymentRequired(challenge(), {
    maxAmount: "9999",
  }).valid, false);
});

test("rejects invalid recipient and timeout", () => {
  assert.equal(inspectBaseX402PaymentRequired(challenge([
    requirement({ payTo: "0x1234" }),
  ])).valid, false);
  assert.equal(inspectBaseX402PaymentRequired(challenge([
    requirement({ maxTimeoutSeconds: 0 }),
  ])).valid, false);
});

test("enforces a caller-defined timeout ceiling", () => {
  const result = inspectBaseX402PaymentRequired(challenge(), {
    maxTimeoutSeconds: 30,
  });
  assert.equal(result.valid, false);
  assert.match(result.errors.join(" "), /configured maximum/);
});

test("rejects unknown schemes and malformed requirement entries", () => {
  assert.equal(inspectBaseX402PaymentRequired(challenge([
    requirement({ scheme: "upto" }),
  ])).valid, false);
  assert.equal(inspectBaseX402PaymentRequired(challenge([null])).valid, false);
});

test("rejects invalid policy maximum instead of silently ignoring it", () => {
  const result = inspectBaseX402PaymentRequired(challenge(), { maxAmount: "1.2" });
  assert.equal(result.valid, false);
});
