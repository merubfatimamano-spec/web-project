import express from "express";

import {
  getJudgeIdentity,
  listJudges
} from "../controller/judgeController.js";

import authMiddleware from "../middleware/authMiddleware.js";
import roleMiddleware from "../middleware/roleMiddleware.js";

const router = express.Router();

router.get(
  "/list",
  authMiddleware,
  roleMiddleware("organizer"),
  listJudges
);

router.get(
  "/identity",
  authMiddleware,
  roleMiddleware("judge"),
  getJudgeIdentity
);

export default router;