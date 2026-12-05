import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { scanSolidityForQuantumReadiness } from "./index.mjs";

async function fixture(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), "base-pq-scan-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

test("detects direct ecrecover usage with file and line", async (t) => {
  const root = await fixture(t);
  await writeFile(path.join(root, "Wallet.sol"), "contract Wallet {\n function check(bytes32 h, uint8 v, bytes32 r, bytes32 s) external pure returns(address) {\n return ecrecover(h, v, r, s);\n }\n}");
  const result = await scanSolidityForQuantumReadiness(root);
  assert.equal(result.scannedFiles, 1);
  assert.equal(result.findingCount, 1);
  assert.equal(result.findings[0].ruleId, "solidity-ecrecover");
  assert.equal(result.findings[0].line, 3);
  assert.equal(result.findings[0].severity, "high");
});

test("detects OpenZeppelin recovery and ECDSA imports", async (t) => {
  const root = await fixture(t);
  await writeFile(path.join(root, "Auth.sol"), 'import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";\ncontract Auth { function verify(bytes32 h, bytes memory sig) public pure { ECDSA.recover(h, sig); } }');
  const result = await scanSolidityForQuantumReadiness(root);
  assert.deepEqual(result.findings.map((item) => item.ruleId), ["openzeppelin-ecdsa-recovery", "ecdsa-library-import"]);
});

test("flags fixed 65-byte signature length checks", async (t) => {
  const root = await fixture(t);
  await writeFile(path.join(root, "Verifier.sol"), "contract Verifier {\n function verify(bytes memory signature) external pure {\n require(signature.length == 65);\n }\n}");
  const result = await scanSolidityForQuantumReadiness(root);
  assert.equal(result.findings.length, 1);
  assert.equal(result.findings[0].ruleId, "fixed-65-byte-signature");
});

test("scans nested Solidity files and skips generated directories", async (t) => {
  const root = await fixture(t);
  await mkdir(path.join(root, "src"), { recursive: true });
  await mkdir(path.join(root, "node_modules", "vendor"), { recursive: true });
  await writeFile(path.join(root, "src", "A.sol"), "contract A { function x(bytes32 h) external pure returns(address) { return ecrecover(h, 27, bytes32(0), bytes32(0)); } }");
  await writeFile(path.join(root, "node_modules", "vendor", "B.sol"), "contract B { function x(bytes32 h) external pure returns(address) { return ecrecover(h, 27, bytes32(0), bytes32(0)); } }");
  const result = await scanSolidityForQuantumReadiness(root);
  assert.equal(result.scannedFiles, 1);
  assert.equal(result.findingCount, 1);
});

test("returns an empty result for a project with no Solidity files", async (t) => {
  const root = await fixture(t);
  await writeFile(path.join(root, "README.md"), "# no Solidity here");
  const result = await scanSolidityForQuantumReadiness(root);
  assert.equal(result.scannedFiles, 0);
  assert.equal(result.findingCount, 0);
  assert.match(result.disclaimer, /does not prove quantum resistance/);
});

test("rejects invalid targets and non-Solidity files", async (t) => {
  const root = await fixture(t);
  const markdown = path.join(root, "README.md");
  await writeFile(markdown, "hello");
  await assert.rejects(scanSolidityForQuantumReadiness(""), /target/);
  await assert.rejects(scanSolidityForQuantumReadiness(markdown), /\.sol extension/);
  await assert.rejects(scanSolidityForQuantumReadiness(path.join(root, "missing")), /does not exist/);
});

test("supports scanning a single Solidity file", async (t) => {
  const root = await fixture(t);
  const file = path.join(root, "Account.sol");
  await writeFile(file, "contract Account { function f(bytes32 h) external pure returns(address) { return ecrecover(h, 27, bytes32(0), bytes32(0)); } }");
  const result = await scanSolidityForQuantumReadiness(file);
  assert.equal(result.scannedFiles, 1);
  assert.equal(result.findings[0].ruleId, "solidity-ecrecover");
});
