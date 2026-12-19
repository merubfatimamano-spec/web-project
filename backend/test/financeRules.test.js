import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateInvoiceAmounts,
  calculateRefundEntitlement,
  getOutstandingRefund,
  roundHalfUp
} from "../utils/financeRules.js";

test("applies a 15 percent discount only before the exact midpoint", () => {
  const window = {
    fee: 1001,
    openingTime: "2026-06-01T10:00:00Z",
    closingTime: "2026-06-01T14:00:00Z"
  };
  assert.deepEqual(
    calculateInvoiceAmounts({ ...window, confirmedAt: "2026-06-01T11:59:59Z" }),
    { originalFee: 1001, discountAmount: 150, amountDue: 851 }
  );
  assert.deepEqual(
    calculateInvoiceAmounts({ ...window, confirmedAt: "2026-06-01T12:00:00Z" }),
    { originalFee: 1001, discountAmount: 0, amountDue: 1001 }
  );
});

test("rounds non-negative currency halves up and calculates refund balances", () => {
  assert.equal(roundHalfUp(10.5), 11);
  assert.equal(calculateRefundEntitlement(101, "voluntary"), 81);
  assert.equal(calculateRefundEntitlement(101, "organizer"), 101);
  assert.equal(getOutstandingRefund(81, 30), 51);
});
