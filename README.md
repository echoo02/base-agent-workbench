# Base Agent Workbench

A community-driven repository for experimenting with AI agents on the Base ecosystem.

## Purpose

This repository is intended to help developers:

- Build AI agents for Base
- Learn Base development
- Share open-source examples
- Improve developer onboarding

## Getting Started

Clone the repository:

```bash
git clone https://github.com/echoo02/base-agent-workbench.git
```

Move into the project:

```bash
cd base-agent-workbench
```

## Guides

- [Base Sepolia agent quickstart](docs/base-sepolia-agent-quickstart.md) — connect a Node.js application or agent tool to Base Sepolia using a read-only RPC provider.
- [Troubleshooting](docs/TROUBLESHOOTING.md) — resolve common setup, RPC, and wallet issues, including safe handling of environment variables and signing keys.

## Examples

- [Base transaction receipt watcher](examples/base-receipt-watcher/README.md) — wait for a transaction receipt and confirmation depth without signing or broadcasting.
- [Base ERC-20 transfer calldata builder](examples/base-erc20-transfer-calldata/README.md) — encode an unsigned token transfer request with exact integer arithmetic.
- [Base USDC payment preflight](examples/base-usdc-payment-preflight/README.md) — check an agent wallet's token balance and spender allowance before a payment.
- [Base ERC-20 token metadata reader](examples/base-erc20-token-metadata/README.md) — read and validate ERC-20 name, symbol, and decimals on Base Mainnet or Base Sepolia.
- [Base ERC-20 allowance inspector](examples/base-erc20-allowance/README.md) — inspect an owner's token approval for a spender using read-only RPC calls.
- [Base transaction nonce inspector](examples/base-nonce-inspector/README.md) — compare an account's latest and pending transaction nonces before an agent prepares another transaction.
- [Base total transaction fee estimator](examples/base-total-fee-estimator/README.md) — estimate L2 execution, L1 data, and operator fee components before a transaction is submitted.
- [Base ERC-20 approval calldata builder](examples/base-erc20-approve-calldata/README.md) — encode unsigned token approvals and zero-allowance revocations with exact uint256 arithmetic.
- [Base EIP-1559 replacement fee calculator](examples/base-eip1559-replacement-fees/README.md) — calculate integer-safe replacement max-fee and priority-fee values for pending transactions.
- [Base post-quantum readiness scanner](examples/base-post-quantum-readiness/README.md) — inventory Solidity dependencies on classical ECDSA recovery and fixed signature formats ahead of Base's post-quantum transition.
- [Base agent transaction preflight](examples/base-agent-transaction-preflight/README.md) — simulate an unsigned transaction, estimate gas, and apply a caller-defined gas ceiling before an agent requests authorization.
- [Base agent RPC request governor](examples/base-agent-rpc-request-governor/README.md) — cap concurrent outbound RPC work and bound queued tasks in a Node.js agent process.
- [Base RPC endpoint health probe](examples/base-rpc-endpoint-health-probe/README.md) — verify Base chain identity, latest block access, and ordered RPC-provider fallback.
- [Base agent RPC circuit breaker](examples/base-agent-rpc-circuit-breaker/README.md) — stop repeated calls to an unhealthy RPC provider and allow a controlled recovery probe.
- [Base GitHub contributor agent](examples/base-github-contributor-agent/README.md) — turn agent-ready issues into reviewable pull requests with scoped generation and CI guardrails.
- [Base agent spend budget guard](examples/base-agent-spend-budget-guard/README.md) — enforce per-agent spend caps with exact integer accounting and idempotent request tracking.
- [Base transaction finality monitor](examples/base-transaction-finality-monitor/README.md) — inspect transaction inclusion, canonical block hashes, and safe/finalized status using read-only RPC calls.
- [Base bounded event log scanner](examples/base-bounded-log-scanner/README.md) — scan contract events over capped block ranges with address/topic filters and duplicate-log protection.
- [Base transaction cost receipt analyzer](examples/base-transaction-cost-receipt-analyzer/README.md) — calculate actual L2 execution and receipt-reported L1 data fees after a Base transaction is mined.
- [Base indexer checkpoint verifier](examples/base-indexer-checkpoint-verifier/README.md) — verify persisted event-indexer block hashes and confirmation depth to detect reorgs before continuing scans.
- [Base USDC payment receipt verifier](examples/base-usdc-payment-receipt-verifier/README.md) — verify an exact ERC-20 payment against a canonical Base transaction receipt, token contract, recipient, amount, and confirmation depth.
- [Base x402 payment requirements guard](examples/base-x402-payment-requirements-guard/README.md) — inspect x402 v2 payment options and enforce Base network, token allowlist, amount, and timeout policies before an agent authorizes payment.
- [Base x402 clearing offer guard](examples/base-x402-clearing-offer-guard/README.md) — validate Base Sepolia clearing offers and enforce exact micro-dollar price ceilings before an agent selects a pay-per-use service.
- [Base persistent agent spend ledger](examples/base-persistent-spend-ledger/README.md) — persist per-agent spend budgets and idempotency records across process restarts with a single-process JSONL ledger.
- [Base agent nonce reservations](examples/base-agent-nonce-reservations/README.md) — coordinate unique pending nonces across concurrent transaction tasks in one agent process.
- [Base RPC quantity codec](examples/base-rpc-quantity-codec/README.md) — parse, format, and normalize canonical hexadecimal JSON-RPC QUANTITY values with integer-safe handling.
- [Base RPC batch correlator](examples/base-rpc-batch-correlator/README.md) — match batched JSON-RPC responses to request IDs, restore request order, and detect missing or duplicate responses.
- [Base token amount codec](examples/base-token-amount-codec/README.md) — convert human-readable ERC-20 amounts to integer base units without floating-point precision loss.

- [Base EIP-1559 fee history quote](examples/base-eip1559-fee-history-quote/README.md) — build an advisory max-fee quote from recent Base fee history using integer-safe median priority-fee sampling.

- [Base RPC read retry policy](examples/base-rpc-read-retry-policy/README.md) — retry transient Base JSON-RPC provider failures with bounded backoff, Retry-After support, and a read-only method allowlist.
- [Base pinned RPC read cache](examples/base-pinned-rpc-read-cache/README.md) — cache selected read-only RPC results at explicit Base block references with TTL and bounded LRU eviction.
- [Base RPC provider quorum checker](examples/base-rpc-provider-quorum-check/README.md) — compare chain identity and a shared block hash across independent RPC providers before trusting a read.

- [Base agent transaction policy guard](examples/base-agent-transaction-policy-guard/README.md) — enforce explicit sender, recipient, calldata-selector, native-value, and gas-limit rules before an agent requests transaction authorization.

- [Base contract runtime code verifier](examples/base-contract-runtime-code-verifier/README.md) — compare deployed Base contract bytecode with a trusted SHA-256 fingerprint before an agent interacts with it.

- [Base ERC-20 batch payout planner](examples/base-erc20-batch-payout-planner/README.md) — prepare bounded unsigned ERC-20 payout batches with duplicate-recipient protection and exact aggregate amount limits.
- [Base ERC-20 transfer log decoder](examples/base-erc20-transfer-log-decoder/README.md) — decode standard Base token transfer events with exact amounts, address filters, duplicate protection, and removed-log status.

## Contributing

Contributions are welcome.

Please read the [CONTRIBUTING.md](CONTRIBUTING.md) guide before submitting a Pull Request.

## Roadmap

- AI Agent examples
- Base integrations
- Deployment guides
- MCP examples
- x402 payment examples

## License

MIT
