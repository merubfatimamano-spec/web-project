export const roundHalfUp = (amount) => Math.floor(amount + 0.5);

export const calculateInvoiceAmounts = ({
  fee,
  openingTime,
  closingTime,
  confirmedAt
}) => {
  const originalFee = Number(fee);
  const opening = new Date(openingTime).getTime();
  const closing = new Date(closingTime).getTime();
  const confirmed = new Date(confirmedAt).getTime();
  if (
    !Number.isInteger(originalFee) ||
    originalFee < 0 ||
    !Number.isFinite(opening) ||
    !Number.isFinite(closing) ||
    closing <= opening ||
    !Number.isFinite(confirmed)
  ) {
    throw new Error("Cannot calculate an invoice from invalid fee or timestamps.");
  }

  const midpoint = opening + (closing - opening) / 2;
  const discountAmount = confirmed < midpoint
    ? roundHalfUp(originalFee * 0.15)
    : 0;
  return {
    originalFee,
    discountAmount,
    amountDue: originalFee - discountAmount
  };
};

export const calculateRefundEntitlement = (verifiedAmount, basis) => {
  if (!Number.isInteger(verifiedAmount) || verifiedAmount < 0) {
    throw new Error("Verified payment amount must be a non-negative whole number.");
  }
  if (basis === "voluntary") return roundHalfUp(verifiedAmount * 0.8);
  if (basis === "organizer" || basis === "cancellation") return verifiedAmount;
  throw new Error("Invalid refund basis.");
};

export const getOutstandingRefund = (entitlement, refundsPaid) =>
  Math.max(0, entitlement - refundsPaid);
