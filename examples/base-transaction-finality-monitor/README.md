# Base Transaction Finality Monitor

A dependency-free, read-only Node.js utility for checking the inclusion and finality state of a transaction on Base Mainnet or Base Sepolia.

It verifies the RPC chain ID, reads the transaction receipt, compares the receipt block hash with the canonical block at that height, and checks whether the endpoint supports the standard safe and finalized block tags.

## Usage

    import { createFinalityMonitor } from "./index.mjs";

    const monitor = createFinalityMonitor({
      rpcUrl: process.env.BASE_RPC_URL,
      expectedChainId: 8453, // 84532 for Base Sepolia
    });

    const result = await monitor.inspectTransaction("0xYOUR_TRANSACTION_HASH");
    console.log(result);

    if (result.status !== "finalized") {
      // Apply your application's own retry or settlement policy.
    }

## Status values

- pending: no transaction receipt is available yet.
- included: a receipt exists and its block hash matches the canonical block, but safe/finalized status is not established.
- safe: the canonical receipt block is at or below the endpoint's safe head.
- finalized: the canonical receipt block is at or below the endpoint's finalized head.
- reorged: the block currently returned at the receipt height has a different hash.

Execution is reported independently from finality through `executionStatus` (`succeeded` or `reverted`) and `transactionSucceeded`. A reverted transaction can still be included, safe, or finalized: finality describes the block, not whether the transaction call succeeded. Pending transactions return `null` for execution status. Invalid receipt status values are rejected.

The result includes the decimal chain ID, receipt block number, confirmation count, receipt status, and whether the endpoint supports each finality tag. Confirmation counts and block numbers are decimal strings to avoid precision loss.

## API

- createFinalityMonitor({ rpcUrl, expectedChainId, fetchImpl?, timeoutMs? }) creates a monitor. Only Base Mainnet (8453) and Base Sepolia (84532) are accepted.
- inspectTransaction(transactionHash) returns a snapshot of the transaction's current receipt and finality state.
- fetchImpl can be injected for tests or a custom transport. The default uses Node.js fetch.
- timeoutMs defaults to 10 seconds and must be a positive safe integer.

## Tests

    node --test examples/base-transaction-finality-monitor/index.test.mjs

## Important limitations

- This utility is read-only. It does not access wallets or private keys, sign transactions, or broadcast transactions.
- Support for safe and finalized block tags depends on the RPC endpoint. Unsupported tags produce null finality values; they are not treated as false.
- The result is a point-in-time RPC observation, not a guarantee that a transaction cannot be reorganized later. Applications should re-check before high-value settlement decisions and apply their own confirmation policy.
- Finality and execution outcome are independent. Check `executionStatus` / `transactionSucceeded` before treating a finalized transaction as a successful operation.
- RPC providers may differ in availability, rate limits, and tag support. Use a trusted Base RPC endpoint.
