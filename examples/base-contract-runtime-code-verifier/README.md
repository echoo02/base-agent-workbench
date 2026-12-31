# Base Contract Runtime Code Verifier

A dependency-free Node.js utility that fetches deployed runtime bytecode from Base and compares its SHA-256 fingerprint with a value pinned by the application.

## What it checks

1. Confirms the RPC endpoint is connected to the expected Base Mainnet (8453) or Base Sepolia (84532) chain.
2. Fetches runtime bytecode with `eth_getCode` at `latest`, `safe`, `finalized`, or an explicit hex block number.
3. Computes a SHA-256 digest locally and compares it with the expected fingerprint.
4. Returns the expected and observed fingerprints, code size, block reference, and a boolean verification result.

## Usage

Compute the trusted fingerprint from audited build output or a separately verified deployment artifact, then pin it in trusted application configuration:

```js
import { verifyBaseContractRuntimeCode } from './index.mjs';

const result = await verifyBaseContractRuntimeCode({
  rpcUrl: process.env.BASE_RPC_URL,
  address: '0xYourContractAddress',
  expectedSha256: process.env.EXPECTED_RUNTIME_SHA256,
  expectedChainId: 8453,
  blockTag: 'safe',
});

if (!result.verified) {
  throw new Error('Contract runtime bytecode fingerprint mismatch');
}
```

Run tests:

```bash
node --test examples/base-contract-runtime-code-verifier/index.test.mjs
```

## Important limitations

- SHA-256 is used as an application-level fingerprint; it is not Ethereum's Keccak-256 code hash.
- Obtain the expected digest from a trusted, independently reviewed deployment artifact. Do not fetch both the code and expected digest from the same untrusted source.
- Proxy runtime bytecode generally remains constant while its implementation can change. Verify the proxy's implementation/admin slots and implementation bytecode separately when applicable.
- Matching bytecode does not prove that a contract is safe, audited, or free of vulnerabilities.
- The utility is read-only. It does not sign, submit transactions, or grant wallet permissions.
