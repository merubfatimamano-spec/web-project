import express from "express";
import authMiddleware from "../middleware/authMiddleware.js";
import roleMiddleware from "../middleware/roleMiddleware.js";
import { getAuditTrail } from "../controller/auditController.js";

const router = express.Router();

router.get("/", authMiddleware, roleMiddleware("admin"), getAuditTrail);

export default router;
