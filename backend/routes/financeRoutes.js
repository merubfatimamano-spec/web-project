import express from "express";
import {
  createPayment,
  decidePayment,
  getMyStatements,
  listPendingPayments,
  payRefund,
  readFinancialReport,
  readPaymentHistory
} from "../controller/financeController.js";
import authMiddleware from "../middleware/authMiddleware.js";
import roleMiddleware from "../middleware/roleMiddleware.js";

const router = express.Router();

router.use(authMiddleware);
router.get("/statements", roleMiddleware("participant"), getMyStatements);
router.post("/entries/:entryId/payments", roleMiddleware("participant"), createPayment);
router.get("/admin/payments/pending", roleMiddleware("admin"), listPendingPayments);
router.put("/admin/payments/:paymentId/decision", roleMiddleware("admin"), decidePayment);
router.post("/admin/entries/:entryId/refunds", roleMiddleware("admin"), payRefund);
router.get("/admin/history", roleMiddleware("admin"), readPaymentHistory);
router.get("/admin/report", roleMiddleware("admin"), readFinancialReport);

export default router;
