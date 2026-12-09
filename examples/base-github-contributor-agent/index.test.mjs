import test from "node:test";
import assert from "node:assert/strict";
import { extractResponseText, validateAgentOutput } from "./index.mjs";

function validOutput() {
  return {
    title: "feat: add Base read-only example",
    summary: "Adds a focused read-only Base example with documentation and offline tests.",
    files: [
      { path: "examples/base-read-only-tool/README.md", content: "# Example\n" },
      { path: "examples/base-read-only-tool/index.mjs", content: "export function read() {}\n" },
      { path: "examples/base-read-only-tool/index.test.mjs", content: "import test from 'node:test';\n" }
    ]
  };
}

test("accepts exactly three files in one new example directory", () => {
  const result = validateAgentOutput(validOutput());
  assert.equal(result.slug, "base-read-only-tool");
  assert.equal(result.files.length, 3);
});

test("rejects paths outside examples", () => {
  const output = validOutput();
  output.files[0].path = "../../.github/workflows/unsafe.yml";
  assert.throws(() => validateAgentOutput(output), /inside examples/);
});

test("rejects mixed example directories", () => {
  const output = validOutput();
  output.files[2].path = "examples/another-tool/index.test.mjs";
  assert.throws(() => validateAgentOutput(output), /one example directory/);
});

test("rejects overwriting existing files", () => {
  assert.throws(
    () => validateAgentOutput(validOutput(), new Set(["examples/base-read-only-tool/index.mjs"])),
    /Refusing to overwrite/
  );
});

test("requires implementation, documentation, and tests", () => {
  const output = validOutput();
  output.files.pop();
  assert.throws(() => validateAgentOutput(output), /exactly three/);
});

test("rejects duplicate paths", () => {
  const output = validOutput();
  output.files[2].path = output.files[1].path;
  assert.throws(() => validateAgentOutput(output), /Duplicate generated path/);
});

test("extracts Responses API output_text", () => {
  assert.equal(extractResponseText({ output_text: "{\"ok\":true}" }), "{\"ok\":true}");
});

test("extracts text from output content blocks", () => {
  const response = {
    output: [
      { content: [{ type: "output_text", text: "{\"title\":" }, { type: "output_text", text: "\"Example\"}" }] }
    ]
  };
  assert.equal(extractResponseText(response), "{\"title\":\n\"Example\"}");
});

test("rejects oversized generated files", () => {
  const output = validOutput();
  output.files[1].content = "x".repeat(24001);
  assert.throws(() => validateAgentOutput(output), /too large/);
});
