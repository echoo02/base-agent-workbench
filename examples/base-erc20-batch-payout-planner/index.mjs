import { buildBaseErc20Transfer, parseTokenAmount } from "../base-erc20-transfer-calldata/index.mjs";

const DEFAULT_MAX_RECIPIENTS = 100;

/**
 * Build a bounded list of unsigned ERC-20 transfers for a Base payout batch.
 * No RPC, wallet, signing, approval, or transaction submission is performed.
 */
export function planBaseErc20BatchPayout({
  chainId,
  tokenAddress,
  decimals,
  payments,
  maxRecipients = DEFAULT_MAX_RECIPIENTS,
  maxTotalAmount,
} = {}) {
  if (!Array.isArray(payments) || payments.length === 0) {
    throw new TypeError("payments must be a non-empty array");
  }
  if (!Number.isSafeInteger(maxRecipients) || maxRecipients < 1) {
    throw new TypeError("maxRecipients must be a positive safe integer");
  }
  if (payments.length > maxRecipients) {
    throw new RangeError(`payments exceeds the recipient limit of ${maxRecipients}`);
  }

  const totalLimit = maxTotalAmount === undefined
    ? null
    : parseTokenAmount(maxTotalAmount, decimals);
  const seenRecipients = new Set();
  let total = 0n;

  const transfers = payments.map((payment, index) => {
    if (!payment || typeof payment !== "object" || Array.isArray(payment)) {
      throw new TypeError(`payments[${index}] must be an object`);
    }
    const transfer = buildBaseErc20Transfer({
      chainId,
      tokenAddress,
      recipientAddress: payment.recipientAddress,
      amount: payment.amount,
      decimals,
    });

    if (seenRecipients.has(transfer.recipientAddress)) {
      throw new RangeError(`duplicate recipient at payments[${index}]`);
    }
    seenRecipients.add(transfer.recipientAddress);
    total += BigInt(transfer.rawAmount);

    if (totalLimit !== null && total > totalLimit) {
      throw new RangeError("batch total exceeds maxTotalAmount");
    }

    return { ...transfer, index };
  });

  return {
    chainId,
    tokenAddress: transfers[0].to,
    decimals,
    recipientCount: transfers.length,
    totalRawAmount: total.toString(),
    totalAmount: formatUnits(total, decimals),
    transfers,
  };
}

function formatUnits(value, decimals) {
  const digits = value.toString().padStart(decimals + 1, "0");
  if (decimals === 0) return digits;
  const whole = digits.slice(0, -decimals);
  const fraction = digits.slice(-decimals).replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole;
}
