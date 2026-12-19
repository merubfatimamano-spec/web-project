import mongoose from "mongoose";
import AuditLog from "../models/AuditLog.js";
import Event from "../models/event.js";
import Festival from "../models/festival.js";
import Invoice from "../models/Invoice.js";
import PaymentSubmission from "../models/PaymentSubmission.js";
import RefundInstallment from "../models/RefundInstallment.js";
import Registration from "../models/Registration.js";
import { calculateInvoiceAmounts, calculateRefundEntitlement, getOutstandingRefund } from "../utils/financeRules.js";
import { inTransaction } from "./transactionService.js";

export class FinanceError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const getFestivalTime = async (session) => {
  const query = Festival.findOne();
  if (session) query.session(session);
  const festival = await query;
  if (!festival?.isConfigured) {
    throw new FinanceError(400, "Festival is not configured.");
  }
  return festival.festivalClock;
};

const writeAudit = (action, entityType, entityId, actor, festivalAt, before, after, session) =>
  AuditLog.create(
    [{
      actor: actor?._id || null,
      actorRole: actor?.role || "system",
      action,
      entityType,
      entityId,
      festivalAt,
      before,
      after
    }],
    { session }
  );

export async function ensureInvoiceForEntry(entry, event, session = null) {
  if (!entry || !event || !["confirmed", "withdrawn"].includes(entry.status)) {
    return null;
  }
  const confirmedAt = entry.confirmedAt || entry.submittedAt || entry.createdAt;
  if (!confirmedAt) throw new FinanceError(400, "A confirmation timestamp is required for invoicing.");
  const amounts = calculateInvoiceAmounts({
    fee: event.fee,
    openingTime: event.openingTime,
    closingTime: event.closingTime,
    confirmedAt
  });
  const withdrawn = entry.status === "withdrawn";
  const options = {
    upsert: true,
    new: true,
    setDefaultsOnInsert: true
  };
  if (session) options.session = session;
  return Invoice.findOneAndUpdate(
    { entry: entry._id },
    {
      $setOnInsert: {
        entry: entry._id,
        event: event._id,
        ...amounts,
        confirmedAt,
        outstandingBalance: withdrawn ? 0 : amounts.amountDue,
        status: withdrawn
          ? "voided"
          : amounts.amountDue === 0
            ? "settled"
            : "unpaid",
        voidedAt: withdrawn ? confirmedAt : null,
        voidReason: withdrawn ? "entry_withdrawn" : ""
      }
    },
    options
  );
}

export async function backfillConfirmedInvoices() {
  const invoicedEntryIds = await Invoice.distinct("entry");
  const entries = await Registration.find({
    status: "confirmed",
    _id: { $nin: invoicedEntryIds }
  })
    .populate("event");
  let created = 0;
  for (const entry of entries) {
    if (!entry.event) continue;
    await ensureInvoiceForEntry(entry, entry.event);
    created += 1;
  }
  return { created };
}

const canSubmitForEntry = (entry, user) => {
  if (user.role !== "participant") return false;
  if (entry.registrationType === "Competition") {
    return String(entry.captain) === String(user._id);
  }
  return entry.members.some((member) => String(member.user) === String(user._id));
};

export async function submitPayment({ entryId, user, amount, reference }) {
  if (!mongoose.isValidObjectId(entryId)) {
    throw new FinanceError(400, "Invalid entry ID.");
  }
  if (typeof reference !== "string" || !reference.trim()) {
    throw new FinanceError(400, "A payment reference is required.");
  }
  const normalizedReference = reference.trim().toLowerCase();
  return inTransaction(async (session) => {
    const existingPayment = await PaymentSubmission.findOne({
      referenceKey: normalizedReference
    }).session(session);
    if (existingPayment) {
      if (
        String(existingPayment.entry) === String(entryId) &&
        String(existingPayment.submittedBy) === String(user._id) &&
        existingPayment.amount === Number(amount)
      ) {
        return { payment: existingPayment, replayed: true };
      }
      throw new FinanceError(409, "This payment reference has already been used.");
    }

    const entry = await Registration.findById(entryId).session(session);
    if (!entry || entry.status !== "confirmed") {
      throw new FinanceError(409, "Only confirmed entries can submit payment.");
    }
    if (!canSubmitForEntry(entry, user)) {
      throw new FinanceError(403, "Only the workshop entrant or competition captain may submit payment.");
    }
    const event = await Event.findById(entry.event).session(session);
    if (!event) throw new FinanceError(404, "Event not found.");
    const invoice = await ensureInvoiceForEntry(entry, event, session);
    if (invoice.status === "voided") {
      throw new FinanceError(409, "This invoice has been voided.");
    }
    if (invoice.outstandingBalance === 0) {
      throw new FinanceError(409, "This invoice has no outstanding balance.");
    }
    if (!Number.isInteger(Number(amount)) || Number(amount) !== invoice.outstandingBalance) {
      throw new FinanceError(
        400,
        `Payment amount must equal the outstanding balance of PKR ${invoice.outstandingBalance}.`
      );
    }
    const pending = await PaymentSubmission.exists({
      invoice: invoice._id,
      status: "pending"
    }).session(session);
    if (pending) throw new FinanceError(409, "A payment submission is already pending for this entry.");

    const festivalAt = await getFestivalTime(session);
    const [payment] = await PaymentSubmission.create(
      [{
        invoice: invoice._id,
        entry: entry._id,
        submittedBy: user._id,
        amount: Number(amount),
        reference: reference.trim(),
        referenceKey: normalizedReference,
        status: "pending",
        submittedAt: festivalAt
      }],
      { session }
    );
    const before = { status: invoice.status, outstandingBalance: invoice.outstandingBalance };
    invoice.status = "pending";
    await invoice.save({ session });
    await writeAudit(
      "payment_submitted",
      "payment",
      payment._id,
      user,
      festivalAt,
      before,
      { status: payment.status, amount: payment.amount, reference: payment.reference },
      session
    );
    return { payment, replayed: false };
  });
}

export async function resolvePayment({ paymentId, user, decision, reason = "" }) {
  if (!mongoose.isValidObjectId(paymentId)) {
    throw new FinanceError(400, "Invalid payment ID.");
  }
  if (!["verify", "reject"].includes(decision)) {
    throw new FinanceError(400, "Decision must be verify or reject.");
  }
  if (decision === "reject" && !reason.trim()) {
    throw new FinanceError(400, "A rejection reason is required.");
  }

  return inTransaction(async (session) => {
    const payment = await PaymentSubmission.findById(paymentId).session(session);
    if (!payment) throw new FinanceError(404, "Payment submission not found.");
    const targetStatus = decision === "verify" ? "verified" : "rejected";
    if (payment.status === targetStatus) {
      return { payment, replayed: true };
    }
    if (payment.status !== "pending") {
      throw new FinanceError(409, "This payment submission has already been resolved.");
    }
    const invoice = await Invoice.findById(payment.invoice).session(session);
    if (!invoice) throw new FinanceError(404, "Invoice not found.");
    const festivalAt = await getFestivalTime(session);
    const before = {
      paymentStatus: payment.status,
      verifiedAmount: invoice.verifiedAmount,
      outstandingBalance: invoice.outstandingBalance,
      invoiceStatus: invoice.status
    };

    if (decision === "verify") {
      if (invoice.status === "voided" || payment.amount !== invoice.outstandingBalance) {
        throw new FinanceError(409, "The invoice changed before this payment could be verified.");
      }
      payment.status = "verified";
      invoice.verifiedAmount += payment.amount;
      invoice.outstandingBalance -= payment.amount;
      invoice.status = invoice.outstandingBalance === 0 ? "settled" : "unpaid";
    } else {
      payment.status = "rejected";
      payment.rejectionReason = reason.trim();
      invoice.status = invoice.outstandingBalance === 0 ? "settled" : "unpaid";
    }
    payment.resolvedBy = user._id;
    payment.resolvedAt = festivalAt;
    await payment.save({ session });
    await invoice.save({ session });
    await writeAudit(
      decision === "verify" ? "payment_verified" : "payment_rejected",
      "payment",
      payment._id,
      user,
      festivalAt,
      before,
      {
        paymentStatus: payment.status,
        verifiedAmount: invoice.verifiedAmount,
        outstandingBalance: invoice.outstandingBalance,
        invoiceStatus: invoice.status,
        rejectionReason: payment.rejectionReason
      },
      session
    );
    return { payment, replayed: false };
  });
}

export async function voidInvoiceForWithdrawal({ entry, event, user, festivalAt, session }) {
  if (entry.status !== "confirmed") return null;
  const invoice = await ensureInvoiceForEntry(entry, event, session);
  if (invoice.status === "voided") return invoice;

  const pendingPayments = await PaymentSubmission.find({
    invoice: invoice._id,
    status: "pending"
  }).session(session);
  for (const payment of pendingPayments) {
    payment.status = "voided";
    payment.statusBeforeCancellation = "pending";
    payment.resolvedAt = festivalAt;
    await payment.save({ session });
  }

  const refundBasis = user.role === "participant" ? "voluntary" : "organizer";
  const before = {
    outstandingBalance: invoice.outstandingBalance,
    refundEntitlement: invoice.refundEntitlement,
    status: invoice.status
  };
  invoice.outstandingBalance = 0;
  invoice.refundEntitlement = calculateRefundEntitlement(
    invoice.verifiedAmount,
    refundBasis
  );
  invoice.refundBasis = refundBasis;
  invoice.status = "voided";
  invoice.voidedAt = festivalAt;
  invoice.voidReason = "entry_withdrawn";
  await invoice.save({ session });
  await writeAudit(
    "entry_withdrawn_finance",
    "invoice",
    invoice._id,
    user,
    festivalAt,
    before,
    {
      outstandingBalance: invoice.outstandingBalance,
      refundEntitlement: invoice.refundEntitlement,
      refundBasis: invoice.refundBasis,
      status: invoice.status
    },
    session
  );
  return invoice;
}

export async function applyEventCancellationInvoices({
  eventId,
  user,
  festivalAt,
  session
}) {
  const invoices = await Invoice.find({ event: eventId }).session(session);
  for (const invoice of invoices) {
    const before = {
      status: invoice.status,
      outstandingBalance: invoice.outstandingBalance,
      refundEntitlement: invoice.refundEntitlement,
      refundBasis: invoice.refundBasis
    };
    const relatedPayments = await PaymentSubmission.find({
      invoice: invoice._id
    }).session(session);
    for (const payment of relatedPayments) {
      if (payment.statusBeforeCancellation === null) {
        payment.statusBeforeCancellation = payment.status;
      }
      if (payment.status === "pending") {
        payment.status = "voided";
        payment.resolvedAt = festivalAt;
      }
      await payment.save({ session });
    }

    invoice.outstandingBalance = 0;
    invoice.refundEntitlement = invoice.verifiedAmount;
    invoice.refundBasis = "cancellation";
    invoice.status = "voided";
    invoice.voidedAt = festivalAt;
    invoice.voidReason = "event_cancelled";
    await invoice.save({ session });
    await writeAudit(
      "event_cancellation_refund_entitlement",
      "invoice",
      invoice._id,
      user,
      festivalAt,
      before,
      {
        status: invoice.status,
        outstandingBalance: invoice.outstandingBalance,
        refundEntitlement: invoice.refundEntitlement,
        refundBasis: invoice.refundBasis
      },
      session
    );
  }
  return invoices.length;
}

export async function addRefundInstallment({
  entryId,
  user,
  amount,
  transactionId
}) {
  if (!mongoose.isValidObjectId(entryId)) {
    throw new FinanceError(400, "Invalid entry ID.");
  }
  if (typeof transactionId !== "string" || !transactionId.trim()) {
    throw new FinanceError(400, "A refund transaction ID is required.");
  }
  const transactionKey = transactionId.trim().toLowerCase();
  return inTransaction(async (session) => {
    const existing = await RefundInstallment.findOne({ transactionKey }).session(session);
    if (existing) {
      if (String(existing.entry) === String(entryId) && existing.amount === Number(amount)) {
        return { refund: existing, replayed: true };
      }
      throw new FinanceError(409, "This refund transaction ID has already been used.");
    }
    const invoice = await Invoice.findOne({ entry: entryId }).session(session);
    if (!invoice) throw new FinanceError(404, "Invoice not found.");
    const outstanding = getOutstandingRefund(invoice.refundEntitlement, invoice.refundsPaid);
    if (!Number.isInteger(Number(amount)) || Number(amount) < 1 || Number(amount) > outstanding) {
      throw new FinanceError(400, `Refund installment must be between PKR 1 and PKR ${outstanding}.`);
    }
    const festivalAt = await getFestivalTime(session);
    const [refund] = await RefundInstallment.create(
      [{
        invoice: invoice._id,
        entry: entryId,
        amount: Number(amount),
        transactionId: transactionId.trim(),
        transactionKey,
        paidBy: user._id,
        festivalAt
      }],
      { session }
    );
    const before = { refundsPaid: invoice.refundsPaid, refundEntitlement: invoice.refundEntitlement };
    invoice.refundsPaid += Number(amount);
    await invoice.save({ session });
    await writeAudit(
      "refund_paid",
      "refund",
      refund._id,
      user,
      festivalAt,
      before,
      { refundsPaid: invoice.refundsPaid, refundEntitlement: invoice.refundEntitlement },
      session
    );
    return { refund, replayed: false };
  });
}

export async function getParticipantStatements(userId) {
  const entries = await Registration.find({ "members.user": userId })
    .populate("event", "eventCode title format fee openingTime closingTime");
  for (const entry of entries) {
    if (entry.event && ["confirmed", "withdrawn"].includes(entry.status)) {
      await ensureInvoiceForEntry(entry, entry.event);
    }
  }
  const invoices = await Invoice.find({
    entry: { $in: entries.map((entry) => entry._id) }
  }).populate("event", "eventCode title");
  const invoiceIds = invoices.map((invoice) => invoice._id);
  const [payments, refunds] = await Promise.all([
    PaymentSubmission.find({ invoice: { $in: invoiceIds } }).sort({ submittedAt: 1 }),
    RefundInstallment.find({ invoice: { $in: invoiceIds } }).sort({ festivalAt: 1 })
  ]);
  return invoices.map((invoice) => ({
    invoice,
    entry: entries.find((entry) => String(entry._id) === String(invoice.entry)),
    payments: payments.filter((payment) => String(payment.invoice) === String(invoice._id)),
    refunds: refunds.filter((refund) => String(refund.invoice) === String(invoice._id)),
    refundStillDue: getOutstandingRefund(invoice.refundEntitlement, invoice.refundsPaid)
  }));
}

export const getPendingPayments = () =>
  PaymentSubmission.find({ status: "pending" })
    .populate("invoice")
    .populate({
      path: "entry",
      populate: [{ path: "event", select: "eventCode title" }, { path: "captain", select: "name email" }]
    })
    .populate("submittedBy", "name email")
    .sort({ submittedAt: 1, _id: 1 });

export async function getPaymentHistory({ entryId, reference }) {
  if (!entryId && !reference) {
    throw new FinanceError(400, "Provide an entry ID or payment reference.");
  }
  if (entryId && !mongoose.isValidObjectId(entryId)) {
    throw new FinanceError(400, "Invalid entry ID.");
  }
  if (!entryId && (typeof reference !== "string" || !reference.trim())) {
    throw new FinanceError(400, "A valid payment reference is required.");
  }
  const paymentFilter = entryId
    ? { entry: entryId }
    : { referenceKey: reference.trim().toLowerCase() };
  const payments = await PaymentSubmission.find(paymentFilter)
    .populate("submittedBy", "name email")
    .populate("resolvedBy", "name email")
    .sort({ submittedAt: 1 });
  const entryIds = entryId
    ? [entryId]
    : [...new Set(payments.map((payment) => String(payment.entry)))];
  const [invoices, refunds] = await Promise.all([
    Invoice.find({ entry: { $in: entryIds } }).populate("event", "eventCode title"),
    RefundInstallment.find({ entry: { $in: entryIds } }).populate("paidBy", "name email")
  ]);
  return { invoices, payments, refunds };
}

export async function getFinancialReport({ eventId, organizerId }) {
  if (
    !mongoose.isValidObjectId(eventId) ||
    !mongoose.isValidObjectId(organizerId)
  ) {
    throw new FinanceError(400, "Valid event and organizer IDs are required.");
  }
  const event = await Event.findOne({ _id: eventId, organizer: organizerId })
    .populate("organizer", "name email");
  if (!event) throw new FinanceError(404, "Event not found for this organizer.");
  const invoices = await Invoice.find({ event: event._id });
  const invoiceIds = invoices.map((invoice) => invoice._id);
  const [entries, verifiedPayments, refunds] = await Promise.all([
    Registration.aggregate([
      { $match: { event: event._id } },
      { $group: { _id: "$status", count: { $sum: 1 } } }
    ]),
    PaymentSubmission.aggregate([
      { $match: { invoice: { $in: invoiceIds }, status: "verified" } },
      { $group: { _id: null, total: { $sum: "$amount" } } }
    ]),
    RefundInstallment.aggregate([
      { $match: { invoice: { $in: invoiceIds } } },
      { $group: { _id: null, total: { $sum: "$amount" } } }
    ])
  ]);
  const receipts = verifiedPayments[0]?.total || 0;
  const refundsPaid = refunds[0]?.total || 0;
  return {
    event: {
      id: event._id,
      eventCode: event.eventCode,
      title: event.title,
      organizer: event.organizer
    },
    entries: Object.fromEntries(entries.map((item) => [item._id, item.count])),
    verifiedReceipts: receipts,
    refundsPaid,
    refundsOutstanding: invoices.reduce(
      (total, invoice) => total + getOutstandingRefund(invoice.refundEntitlement, invoice.refundsPaid),
      0
    ),
    netCashRetained: receipts - refundsPaid
  };
}
