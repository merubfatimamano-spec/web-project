import {
  addRefundInstallment,
  FinanceError,
  getFinancialReport,
  getParticipantStatements,
  getPaymentHistory,
  getPendingPayments,
  resolvePayment,
  submitPayment
} from "../services/financeService.js";

const respondWithError = (res, error, fallbackMessage) => {
  const status = error instanceof FinanceError ? error.status : error.code === 11000 ? 409 : 500;
  return res.status(status).json({
    message: error.code === 11000
      ? "This reference or transaction ID has already been used."
      : error.message || fallbackMessage
  });
};

export const createPayment = async (req, res) => {
  try {
    const result = await submitPayment({
      entryId: req.params.entryId,
      user: req.user,
      amount: req.body.amount,
      reference: req.body.reference
    });
    res.status(result.replayed ? 200 : 201).json({
      message: result.replayed ? "Payment request already recorded." : "Payment submitted for review.",
      payment: result.payment
    });
  } catch (error) {
    respondWithError(res, error, "Failed to submit payment.");
  }
};

export const getMyStatements = async (req, res) => {
  try {
    res.status(200).json({
      statements: await getParticipantStatements(req.user._id)
    });
  } catch (error) {
    respondWithError(res, error, "Failed to load statements.");
  }
};

export const listPendingPayments = async (req, res) => {
  try {
    res.status(200).json({ payments: await getPendingPayments() });
  } catch (error) {
    respondWithError(res, error, "Failed to get pending payments.");
  }
};

export const decidePayment = async (req, res) => {
  try {
    const result = await resolvePayment({
      paymentId: req.params.paymentId,
      user: req.user,
      decision: req.body.decision,
      reason: req.body.reason || ""
    });
    res.status(200).json({
      message: result.replayed ? "Payment decision was already recorded." : "Payment decision saved.",
      payment: result.payment
    });
  } catch (error) {
    respondWithError(res, error, "Failed to resolve payment.");
  }
};

export const payRefund = async (req, res) => {
  try {
    const result = await addRefundInstallment({
      entryId: req.params.entryId,
      user: req.user,
      amount: req.body.amount,
      transactionId: req.body.transactionId
    });
    res.status(result.replayed ? 200 : 201).json({
      message: result.replayed ? "Refund installment was already recorded." : "Refund installment recorded.",
      refund: result.refund
    });
  } catch (error) {
    respondWithError(res, error, "Failed to record refund.");
  }
};

export const readPaymentHistory = async (req, res) => {
  try {
    res.status(200).json(await getPaymentHistory({
      entryId: req.query.entryId,
      reference: req.query.reference
    }));
  } catch (error) {
    respondWithError(res, error, "Failed to load payment history.");
  }
};

export const readFinancialReport = async (req, res) => {
  try {
    res.status(200).json(await getFinancialReport({
      eventId: req.query.eventId,
      organizerId: req.query.organizerId
    }));
  } catch (error) {
    respondWithError(res, error, "Failed to generate financial report.");
  }
};
