#!/usr/bin/env node
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const SKIP_DIRS = new Set([".git", "node_modules", "out", "cache", "artifacts"]);

const RULES = [
  {
    id: "solidity-ecrecover",
    severity: "high",
    title: "Direct ecrecover usage",
    pattern: /\becrecover\s*\(/i,
    guidance: "Review this direct dependency on the EVM's classical ECDSA recovery primitive and track the Base post-quantum migration guidance.",
  },
  {
    id: "openzeppelin-ecdsa-recovery",
    severity: "high",
    title: "OpenZeppelin ECDSA recovery call",
    pattern: /\bECDSA\s*\.\s*(?:recover|tryRecover)\s*\(/,
    guidance: "Review this ECDSA signature verification path and plan for a replaceable verifier interface.",
  },
  {
    id: "ecdsa-library-import",
    severity: "medium",
    title: "OpenZeppelin ECDSA library import",
    pattern: /\bimport\b[^;]*\bECDSA\b[^;]*;/,
    guidance: "Check whether this imported library is used for signature verification and whether the dependency can be abstracted.",
  },
  {
    id: "fixed-65-byte-signature",
    severity: "medium",
    title: "Fixed 65-byte signature assumption",
    pattern: /(?:signature|sig)\s*\.\s*length\s*(?:==|!=|>=|<=|>|<)\s*65\b|\b65\s*(?:==|!=|>=|<=|>|<)\s*(?:signature|sig)\s*\.\s*length\b/i,
    guidance: "Avoid assuming every future signature scheme has the classical 65-byte ECDSA format; consider scheme-aware parsing.",
  },
];

async function collectSolidityFiles(target) {
  const info = await stat(target).catch(() => null);
  if (!info) throw new Error(`Path does not exist: ${target}`);
  if (info.isFile()) {
    if (!target.toLowerCase().endsWith(".sol")) throw new Error("Input file must have a .sol extension");
    return [target];
  }
  if (!info.isDirectory()) throw new Error("Input must be a Solidity file or directory");

  const files = [];
  async function walk(directory) {
    const entries = await readdir(directory, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const fullPath = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) await walk(fullPath);
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith(".sol")) {
        files.push(fullPath);
      }
    }
  }
  await walk(target);
  return files;
}

export async function scanSolidityForQuantumReadiness(target) {
  if (typeof target !== "string" || target.trim() === "") {
    throw new TypeError("target must be a Solidity file or directory path");
  }
  const files = await collectSolidityFiles(target);
  const findings = [];

  for (const file of files) {
    const source = await readFile(file, "utf8");
    const lines = source.split(/\r?\n/);
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      for (const rule of RULES) {
        if (rule.pattern.test(line)) {
          findings.push({
            ruleId: rule.id,
            severity: rule.severity,
            title: rule.title,
            file: path.relative(process.cwd(), file).split(path.sep).join("/"),
            line: index + 1,
            guidance: rule.guidance,
          });
        }
      }
    }
  }

  return {
    scannedFiles: files.length,
    findingCount: findings.length,
    findings,
    disclaimer: "Heuristic source scan only. Findings require manual review; absence of findings does not prove quantum resistance or security.",
  };
}

async function main() {
  const args = process.argv.slice(2);
  const json = args.includes("--json");
  const target = args.find((arg) => arg !== "--json");
  if (!target || args.filter((arg) => arg !== "--json").length !== 1) {
    throw new Error("Usage: node index.mjs <SOLIDITY_FILE_OR_DIRECTORY> [--json]");
  }
  const result = await scanSolidityForQuantumReadiness(target);
  if (json) {
    console.log(JSON.stringify(result, null, 2));
    return;
  }
  console.log(`Scanned ${result.scannedFiles} Solidity file(s); found ${result.findingCount} potential issue(s).\n`);
  for (const finding of result.findings) {
    console.log(`[${finding.severity.toUpperCase()}] ${finding.file}:${finding.line} — ${finding.title}`);
    console.log(`  ${finding.guidance}`);
  }
  console.log(`\n${result.disclaimer}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
