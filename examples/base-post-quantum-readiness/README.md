# Base post-quantum readiness scanner

A dependency-free Node.js static-analysis helper for Solidity projects targeting Base. It flags common source-code patterns that builders should review while preparing for post-quantum cryptography support.

Base's December 4, 2026 engineering roadmap asks builders to map signature dependencies, identify `ecrecover` usage, review fixed classical signature assumptions, and prepare contracts for cryptographic agility. This tool provides a small first-pass inventory; it is not an official Base tool.

## Run

Requires Node.js 20 or newer.

```bash
node index.mjs ./contracts
node index.mjs ./src/Wallet.sol --json
```

## Current checks

| Finding | Severity | Why it is flagged |
| --- | --- | --- |
| Direct `ecrecover(...)` call | High | Direct use of the EVM's classical ECDSA recovery primitive |
| OpenZeppelin `ECDSA.recover` / `tryRecover` | High | Explicit ECDSA signature verification |
| OpenZeppelin ECDSA import | Medium | Dependency to inspect for actual verification use |
| Signature length hard-coded to 65 bytes | Medium | May assume the conventional ECDSA signature encoding |

The scanner reports file paths, line numbers, rule IDs, and review guidance. JSON output is suitable for CI or follow-up tooling.

## Tests

```bash
node --test index.test.mjs
```

## Recommended builder review

1. Inventory every signature verification path, including inherited contracts and external libraries.
2. Identify contracts that depend directly on `ecrecover` or OpenZeppelin ECDSA recovery.
3. Find assumptions about fixed signature lengths or ECDSA-specific fields.
4. Review whether wallet, account, and authorization logic can support a replaceable signature verifier.
5. Re-test gas, calldata size, signature parsing, and contract upgrade paths when Base publishes its post-quantum specifications and testnet tooling.

Do not deploy a custom post-quantum verifier based on this scanner's output. Wait for reviewed specifications, audited implementations, and supported Base network tooling.

## Limitations and safety

This is a heuristic line-based scanner, not a Solidity parser, formal verification tool, or security audit. It can miss aliases, multiline expressions, assembly, indirect library calls, generated code, and custom verification schemes. It can also report imports that are unused. A clean scan does not mean a project is quantum-resistant, and a finding does not automatically mean a contract is exploitable today. Manual review is required.

The tool does not connect to RPC, access wallets or keys, sign transactions, or modify source files.

## References

- [Base: How Base Is Moving to Post-Quantum Security in 2027](https://www.base.org/blog/post-quantum-roadmap)
- [NIST Post-Quantum Cryptography standards](https://csrc.nist.gov/Projects/Post-Quantum-Cryptography)
