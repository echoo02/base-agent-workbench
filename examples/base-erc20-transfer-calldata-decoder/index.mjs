const TRANSFER_SELECTOR = "a9059cbb";
const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

/**
 * Decode standard ERC-20 transfer(address,uint256) calldata.
 * This function is deliberately offline and performs no RPC or wallet actions.
 *
 * @param {string} calldata Hex-encoded transaction input.
 * @returns {{selector: string, recipient: string, amount: string, isZeroAddress: boolean}}
 */
export function decodeTransferCalldata(calldata) {
  if (typeof calldata !== "string" || !/^0x[0-9a-fA-F]*$/.test(calldata)) {
    throw new TypeError("calldata must be a 0x-prefixed hexadecimal string");
  }

  const data = calldata.slice(2);
  if (data.length !== 8 + 64 + 64) {
    throw new Error("transfer calldata must contain exactly 4 selector bytes and 64 argument bytes");
  }

  const selector = data.slice(0, 8).toLowerCase();
  if (selector !== TRANSFER_SELECTOR) {
    throw new Error("unsupported function selector; expected transfer(address,uint256)");
  }

  const recipientWord = data.slice(8, 72);
  if (!/^0{24}[0-9a-fA-F]{40}$/.test(recipientWord)) {
    throw new Error("recipient address has non-canonical ABI padding");
  }

  const amountWord = data.slice(72, 136);
  const recipient = `0x${recipientWord.slice(24).toLowerCase()}`;
  const amount = BigInt(`0x${amountWord}`).toString(10);

  return {
    selector: `0x${selector}`,
    recipient,
    amount,
    isZeroAddress: recipient === ZERO_ADDRESS,
  };
}
