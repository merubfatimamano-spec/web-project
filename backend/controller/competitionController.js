import {
  CompetitionError,
  decideCompetitionAppeal,
  getJudgeWorkspace,
  getParticipantCompetitionStatus,
  getPublishedResults,
  getPublishedResultVersions,
  listAssignedCompetitions,
  listPendingAppeals,
  publishCompetitionResults,
  saveJudgeDraft,
  submitCompetitionAppeal,
  submitJudgeEvaluation
} from "../services/competitionService.js";

const respondWithError = (res, error, fallbackMessage) => {
  const status = error instanceof CompetitionError
    ? error.status
    : error.code === 11000
      ? 409
      : 500;
  return res.status(status).json({
    message: error.message || fallbackMessage
  });
};

export const readJudgeAssignments = async (req, res) => {
  try {
    res.status(200).json({ competitions: await listAssignedCompetitions(req.user) });
  } catch (error) {
    respondWithError(res, error, "Failed to load assigned competitions.");
  }
};

export const readJudgeWorkspace = async (req, res) => {
  try {
    res.status(200).json(await getJudgeWorkspace({
      eventId: req.params.eventId,
      user: req.user
    }));
  } catch (error) {
    respondWithError(res, error, "Failed to load judging workspace.");
  }
};

export const updateJudgeDraft = async (req, res) => {
  try {
    const evaluation = await saveJudgeDraft({
      eventId: req.params.eventId,
      entryId: req.params.entryId,
      user: req.user,
      scores: req.body.scores
    });
    res.status(200).json({ message: "Private draft saved.", evaluation });
  } catch (error) {
    respondWithError(res, error, "Failed to save evaluation draft.");
  }
};

export const submitJudgeScores = async (req, res) => {
  try {
    const result = await submitJudgeEvaluation({
      eventId: req.params.eventId,
      entryId: req.params.entryId,
      user: req.user,
      scores: req.body.scores,
      requestId: req.body.requestId
    });
    res.status(result.replayed ? 200 : 201).json({
      message: result.replayed ? "Evaluation submission already recorded." : "Evaluation submitted.",
      evaluation: result.evaluation
    });
  } catch (error) {
    respondWithError(res, error, "Failed to submit evaluation.");
  }
};

export const publishResults = async (req, res) => {
  try {
    const result = await publishCompetitionResults({
      eventId: req.params.eventId,
      user: req.user
    });
    res.status(200).json({
      message: result.replayed ? "Results are already published." : "Results published.",
      ranking: result.ranking
    });
  } catch (error) {
    respondWithError(res, error, "Failed to publish results.");
  }
};

export const readResults = async (req, res) => {
  try {
    res.status(200).json(await getPublishedResults({
      eventId: req.params.eventId,
      version: req.query.version
    }));
  } catch (error) {
    respondWithError(res, error, "Failed to load published results.");
  }
};

export const readResultVersions = async (req, res) => {
  try {
    res.status(200).json(await getPublishedResultVersions({
      eventId: req.params.eventId
    }));
  } catch (error) {
    respondWithError(res, error, "Failed to load ranking versions.");
  }
};

export const readMyCompetitionStatus = async (req, res) => {
  try {
    res.status(200).json(await getParticipantCompetitionStatus({
      eventId: req.params.eventId,
      user: req.user
    }));
  } catch (error) {
    respondWithError(res, error, "Failed to load your competition status.");
  }
};

export const createAppeal = async (req, res) => {
  try {
    const result = await submitCompetitionAppeal({
      eventId: req.params.eventId,
      user: req.user,
      criterion: req.body.criterion,
      grounds: req.body.grounds
    });
    res.status(result.replayed ? 200 : 201).json({
      message: result.replayed ? "Appeal already recorded." : "Appeal submitted.",
      appeal: result.appeal
    });
  } catch (error) {
    respondWithError(res, error, "Failed to submit appeal.");
  }
};

export const readPendingAppeals = async (req, res) => {
  try {
    res.status(200).json({ appeals: await listPendingAppeals() });
  } catch (error) {
    respondWithError(res, error, "Failed to load pending appeals.");
  }
};

export const decideAppeal = async (req, res) => {
  try {
    const result = await decideCompetitionAppeal({
      appealId: req.params.appealId,
      user: req.user,
      decision: req.body.decision,
      reason: req.body.reason,
      certifiedScore: req.body.certifiedScore,
      reviewedVersion: req.body.reviewedVersion
    });
    res.status(200).json({
      message: result.replayed ? "Appeal decision already recorded." : "Appeal decision saved.",
      appeal: result.appeal,
      ranking: result.ranking
    });
  } catch (error) {
    respondWithError(res, error, "Failed to decide appeal.");
  }
};
