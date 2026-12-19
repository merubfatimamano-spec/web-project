import express from "express";
import {
  createAppeal,
  decideAppeal,
  publishResults,
  readJudgeAssignments,
  readJudgeWorkspace,
  readMyCompetitionStatus,
  readPendingAppeals,
  readResults,
  readResultVersions,
  submitJudgeScores,
  updateJudgeDraft
} from "../controller/competitionController.js";
import authMiddleware from "../middleware/authMiddleware.js";
import roleMiddleware from "../middleware/roleMiddleware.js";

const router = express.Router();

router.get("/appeals/pending", authMiddleware, roleMiddleware("admin"), readPendingAppeals);
router.put("/appeals/:appealId/decision", authMiddleware, roleMiddleware("admin"), decideAppeal);
router.get("/judge/assignments", authMiddleware, roleMiddleware("judge"), readJudgeAssignments);
router.get("/:eventId/results/versions", readResultVersions);
router.get("/:eventId/results", readResults);
router.post("/:eventId/publish", authMiddleware, roleMiddleware("organizer"), publishResults);
router.get("/:eventId/judging", authMiddleware, roleMiddleware("judge"), readJudgeWorkspace);
router.put(
  "/:eventId/entries/:entryId/draft",
  authMiddleware,
  roleMiddleware("judge"),
  updateJudgeDraft
);
router.put(
  "/:eventId/entries/:entryId/submission",
  authMiddleware,
  roleMiddleware("judge"),
  submitJudgeScores
);
router.get(
  "/:eventId/my-status",
  authMiddleware,
  roleMiddleware("participant"),
  readMyCompetitionStatus
);
router.post(
  "/:eventId/appeals",
  authMiddleware,
  roleMiddleware("participant"),
  createAppeal
);

export default router;
