# Base ERC-20 token metadata reader

A dependency-free Node.js utility that reads the standard ERC-20 `name()`, `symbol()`, and `decimals()` metadata methods from a token contract on Base Mainnet or Base Sepolia.

## Networks

| Network | Chain ID |
| --- | ---: |
| Base Mainnet | 8453 |
| Base Sepolia | 84532 |

## Run

Requires Node.js 20 or newer and an HTTP(S) JSON-RPC endpoint.

```bash
BASE_RPC_URL=https://mainnet.base.org BASE_CHAIN_ID=8453 \
  node index.mjs <TOKEN_ADDRESS>
```

For Base Sepolia, use `BASE_RPC_URL=https://sepolia.base.org` and `BASE_CHAIN_ID=84532`.

## Use as a module

```js
import { readBaseTokenMetadata } from "./index.mjs";

const metadata = await readBaseTokenMetadata({
  rpcUrl: process.env.BASE_RPC_URL,
  chainId: 8453,
  tokenAddress: "0xTOKEN_CONTRACT_ADDRESS",
});

console.log(metadata.name, metadata.symbol, metadata.decimals);
```

## Behavior

- Verifies `eth_chainId` before making token calls.
- Reads `name()`, `symbol()`, and `decimals()` with read-only `eth_call` requests.
- Decodes standard ABI dynamic strings and legacy `bytes32` name/symbol values.
- Validates ABI response lengths, offsets, UTF-8, and the ERC-20 `uint8` decimals range.
- Returns the chain ID and normalized token address with the metadata.

## Tests

Run mocked tests without a live RPC endpoint:

```bash
node --test index.test.mjs
```

## Safety and limitations

This utility is read-only. It does not request wallet access, use private keys, sign transactions, or broadcast transactions. ERC-20 metadata is supplied by the token contract and is not proof of token legitimacy. Verify the contract address independently; non-standard contracts may not implement these methods or may return malformed data.
