import mongoose from "mongoose";
import AuditLog from "../models/AuditLog.js";
import Attendance from "../models/Attendance.js";
import CompetitionAppeal from "../models/CompetitionAppeal.js";
import CompetitionEvaluation from "../models/CompetitionEvaluation.js";
import Event from "../models/event.js";
import Festival from "../models/festival.js";
import Notification from "../models/Notification.js";
import RankingVersion from "../models/RankingVersion.js";
import Registration from "../models/Registration.js";
import Venue from "../models/Venue.js";
import { assessTeamEligibility, calculateRankings, scoreCriteria, validateScore } from "../utils/competitionRules.js";
import { inTransaction } from "./transactionService.js";

export class CompetitionError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const getFestivalClock = async (session) => {
  const festival = await Festival.findOne().session(session);
  if (!festival?.isConfigured) {
    throw new CompetitionError(400, "Festival is not configured.");
  }
  return festival.festivalClock;
};

const getCompetition = async (eventId, session) => {
  if (!mongoose.isValidObjectId(eventId)) {
    throw new CompetitionError(400, "Invalid event ID.");
  }
  const event = await Event.findById(eventId).session(session);
  if (!event) throw new CompetitionError(404, "Event not found.");
  if (event.format !== "Competition") {
    throw new CompetitionError(409, "This operation is available only for competitions.");
  }
  if (event.cancelledAt) {
    throw new CompetitionError(409, "This competition was cancelled.");
  }
  return event;
};

const ensureAssignedJudge = (event, user) => {
  if (!event.schedule?.judges.some((judge) => String(judge) === String(user._id))) {
    throw new CompetitionError(403, "You are not assigned to judge this competition.");
  }
};

const getFinalizedAttendance = async (event, session) => {
  const attendance = await Attendance.findOne({ event: event._id }).session(session);
  if (!attendance?.finalizedAt) {
    throw new CompetitionError(409, "Attendance must be finalized before evaluation.");
  }
  return attendance;
};

const getEligibility = async (event, session) => {
  const attendance = await getFinalizedAttendance(event, session);
  const entryIds = attendance.entries.map((entry) => entry.entry);
  const registrations = await Registration.find({ _id: { $in: entryIds } }).session(session);
  const registrationsById = new Map(
    registrations.map((entry) => [String(entry._id), entry])
  );
  return attendance.entries.map((snapshot) => {
    const assessment = assessTeamEligibility(snapshot);
    const registration = registrationsById.get(String(snapshot.entry));
    return {
      entryId: snapshot.entry,
      teamName: snapshot.teamName || registration?.teamName || registration?.participant,
      captain: snapshot.captain,
      members: snapshot.members.map((member) => member.user),
      submittedAt: registration?.submittedAt || registration?.createdAt || attendance.openedAt,
      eligible: assessment.eligible,
      reasons: assessment.reasons,
      presentCount: assessment.presentCount,
      rosterCount: assessment.rosterCount,
      requiredPresent: assessment.requiredPresent
    };
  });
};

const getLatestRankingVersion = (eventId, session) =>
  RankingVersion.findOne({ event: eventId }).sort({ version: -1 }).session(session);

const getLatestSubmittedEvaluation = (evaluation) =>
  evaluation?.submissions?.[evaluation.submissions.length - 1] || null;

const createRankingsFromSubmittedScores = async (event, session, overrides = []) => {
  const eligibility = await getEligibility(event, session);
  const eligibleTeams = eligibility.filter((team) => team.eligible);
  if (eligibleTeams.length === 0) {
    throw new CompetitionError(409, "At least one team must qualify before results can be published.");
  }
  const judges = event.schedule.judges.map(String);
  if (judges.length !== 3 || new Set(judges).size !== 3) {
    throw new CompetitionError(409, "Exactly three distinct judges must be assigned.");
  }

  const evaluations = await CompetitionEvaluation.find({
    event: event._id,
    entry: { $in: eligibleTeams.map((team) => team.entryId) },
    judge: { $in: judges }
  }).session(session);
  const byEntryJudge = new Map(
    evaluations.map((evaluation) => [
      `${evaluation.entry}:${evaluation.judge}`,
      getLatestSubmittedEvaluation(evaluation)
    ])
  );
  const teams = eligibleTeams.map((team) => {
    const submissions = judges.map((judge) =>
      byEntryJudge.get(`${team.entryId}:${judge}`)
    );
    if (submissions.some((submission) => !submission)) {
      throw new CompetitionError(409, "Every eligible team needs a submitted evaluation from all three judges.");
    }
    return { ...team, scores: submissions };
  });
  return calculateRankings(teams, overrides);
};

const publicRanking = (ranking) => ({
  entryId: ranking.entryId,
  teamName: ranking.teamName,
  scores: ranking.scores,
  total: ranking.total,
  rank: ranking.rank
});

export async function listAssignedCompetitions(user) {
  const events = await Event.find({
    format: "Competition",
    isPublished: true,
    cancelledAt: null,
    "schedule.judges": user._id
  })
    .select("eventCode title description schedule closingTime")
    .populate("schedule.venue", "code name")
    .sort({ "schedule.startsAt": 1 });
  const evaluations = await CompetitionEvaluation.find({
    event: { $in: events.map((event) => event._id) },
    judge: user._id
  }).select("event entry submissions");
  const progress = new Map();
  for (const evaluation of evaluations) {
    if (evaluation.submissions.length === 0) continue;
    const eventKey = String(evaluation.event);
    progress.set(eventKey, (progress.get(eventKey) || 0) + 1);
  }
  return events.map((event) => ({
    ...event.toObject(),
    ownSubmissionCount: progress.get(String(event._id)) || 0
  }));
}

export async function getJudgeWorkspace({ eventId, user }) {
  return inTransaction(async (session) => {
    const event = await getCompetition(eventId, session);
    ensureAssignedJudge(event, user);
    const attendance = await Attendance.findOne({ event: event._id }).session(session);
    const venue = event.schedule?.venue
      ? await Venue.findById(event.schedule.venue).select("code name").session(session)
      : null;
    const ownEvaluations = await CompetitionEvaluation.find({
      event: event._id,
      judge: user._id
    }).session(session);
    const evaluations = new Map(
      ownEvaluations.map((item) => [String(item.entry), item])
    );
    const teams = attendance?.finalizedAt
      ? await getEligibility(event, session)
      : [];
    return {
      event: {
        _id: event._id,
        eventCode: event.eventCode,
        title: event.title,
        schedule: {
          ...event.schedule,
          venue
        }
      },
      attendanceFinalized: Boolean(attendance?.finalizedAt),
      resultsPublished: Boolean(
        await RankingVersion.exists({ event: event._id }).session(session)
      ),
      eligibleTeams: teams.filter((team) => team.eligible).map((team) => ({
        entryId: team.entryId,
        teamName: team.teamName,
        submittedAt: team.submittedAt,
        ownEvaluation: evaluations.get(String(team.entryId)) || null
      }))
    };
  });
}

const getEntryForJudging = async ({ event, entryId, session }) => {
  if (!mongoose.isValidObjectId(entryId)) {
    throw new CompetitionError(400, "Invalid entry ID.");
  }
  const eligibleTeams = await getEligibility(event, session);
  const team = eligibleTeams.find((item) => String(item.entryId) === String(entryId));
  if (!team) throw new CompetitionError(404, "Competition entry not found.");
  if (!team.eligible) {
    throw new CompetitionError(409, "This team is excluded from scoring.");
  }
  return team;
};

const assertNotPublished = async (event, session) => {
  if (await RankingVersion.exists({ event: event._id }).session(session)) {
    throw new CompetitionError(409, "Evaluations are locked after results are published.");
  }
};

const validateScoreObject = (scores, allowPartial = false) => {
  if (!scores || typeof scores !== "object" || Array.isArray(scores)) {
    throw new CompetitionError(400, "Scores must be an object.");
  }
  const unsupported = Object.keys(scores).filter((key) => !scoreCriteria.includes(key));
  if (unsupported.length) {
    throw new CompetitionError(400, "Only Design, Execution, and Impact scores are allowed.");
  }
  if (!allowPartial && scoreCriteria.some((key) => !validateScore(scores[key]))) {
    throw new CompetitionError(400, "All three scores must be whole numbers from 0 to 100.");
  }
  if (allowPartial && (
    Object.keys(scores).length === 0 ||
    Object.entries(scores).some(([key, value]) => value !== null && !validateScore(value))
  )) {
    throw new CompetitionError(400, "Draft scores must be whole numbers from 0 to 100.");
  }
  return Object.fromEntries(
    Object.entries(scores).filter(([, value]) => value !== null)
  );
};

export async function saveJudgeDraft({ eventId, entryId, user, scores }) {
  const draft = validateScoreObject(scores, true);
  return inTransaction(async (session) => {
    const event = await getCompetition(eventId, session);
    ensureAssignedJudge(event, user);
    await assertNotPublished(event, session);
    const team = await getEntryForJudging({ event, entryId, session });
    const now = await getFestivalClock(session);
    let evaluation = await CompetitionEvaluation.findOne({
      event: event._id,
      entry: team.entryId,
      judge: user._id
    }).session(session);
    if (!evaluation) {
      [evaluation] = await CompetitionEvaluation.create(
        [{ event: event._id, entry: team.entryId, judge: user._id }],
        { session }
      );
    }
    evaluation.draft = draft;
    evaluation.draftUpdatedAt = now;
    await evaluation.save({ session });
    return evaluation;
  });
}

export async function submitJudgeEvaluation({
  eventId,
  entryId,
  user,
  scores,
  requestId
}) {
  const validatedScores = validateScoreObject(scores);
  if (typeof requestId !== "string" || !requestId.trim()) {
    throw new CompetitionError(400, "A submission request ID is required.");
  }
  if (!mongoose.isValidObjectId(entryId)) {
    throw new CompetitionError(400, "Invalid entry ID.");
  }
  return inTransaction(async (session) => {
    const event = await getCompetition(eventId, session);
    ensureAssignedJudge(event, user);
    let evaluation = await CompetitionEvaluation.findOne({
      event: event._id,
      entry: entryId,
      judge: user._id
    }).session(session);
    const priorSubmission = evaluation?.submissions.find(
      (submission) => submission.requestId === requestId.trim()
    );
    if (priorSubmission) {
      if (scoreCriteria.some((criterion) => priorSubmission[criterion] !== validatedScores[criterion])) {
        throw new CompetitionError(409, "A submission request ID cannot be reused with different scores.");
      }
      return { evaluation, replayed: true };
    }
    await assertNotPublished(event, session);
    const team = await getEntryForJudging({ event, entryId, session });
    const festivalAt = await getFestivalClock(session);
    if (!evaluation) {
      [evaluation] = await CompetitionEvaluation.create(
        [{ event: event._id, entry: team.entryId, judge: user._id }],
        { session }
      );
    }
    await getFinalizedAttendance(event, session);
    const lock = await Event.updateOne(
      { _id: event._id },
      { $inc: { evaluationRevision: 1 } },
      { session }
    );
    if (lock.matchedCount !== 1) {
      throw new CompetitionError(409, "Competition changed before the evaluation was submitted.");
    }
    evaluation.submissions.push({
      version: evaluation.submissions.length + 1,
      requestId: requestId.trim(),
      ...validatedScores,
      author: user._id,
      festivalAt
    });
    evaluation.draft = null;
    evaluation.draftUpdatedAt = null;
    await evaluation.save({ session });
    return { evaluation, replayed: false };
  });
}

export async function publishCompetitionResults({ eventId, user }) {
  return inTransaction(async (session) => {
    const event = await getCompetition(eventId, session);
    if (event.organizer.toString() !== user._id.toString()) {
      throw new CompetitionError(403, "Only the event owner may publish results.");
    }
    const latest = await getLatestRankingVersion(event._id, session);
    if (latest) return { ranking: latest, replayed: true };
    const rankings = await createRankingsFromSubmittedScores(event, session);
    const festivalAt = await getFestivalClock(session);
    const [ranking] = await RankingVersion.create(
      [{
        event: event._id,
        version: 1,
        publishedAt: festivalAt,
        publishedBy: user._id,
        source: "publication",
        rankings
      }],
      { session }
    );
    const recipients = [...new Set(rankings.flatMap((item) => item.members.map(String)))];
    if (recipients.length) {
      await Notification.insertMany(
        recipients.map((recipient) => ({
          recipient,
          event: event._id,
          action: "Competition results published",
          message: `${event.eventCode}: competition results are now available.`
        })),
        { session }
      );
    }
    await Event.updateOne(
      { _id: event._id },
      { $inc: { evaluationRevision: 1 } },
      { session }
    );
    await AuditLog.create(
      [{
        actor: user._id,
        actorRole: user.role,
        entityType: "competition",
        entityId: event._id,
        action: "results_published",
        festivalAt,
        before: { published: false },
        after: { version: 1, rankingCount: rankings.length }
      }],
      { session }
    );
    return { ranking, replayed: false };
  });
}

export async function getPublishedResults({ eventId, version }) {
  if (!mongoose.isValidObjectId(eventId)) {
    throw new CompetitionError(400, "Invalid event ID.");
  }
  const event = await Event.findOne({
    _id: eventId,
    format: "Competition",
    isPublished: true,
    cancelledAt: null
  }).select("eventCode title");
  if (!event) throw new CompetitionError(404, "Competition results not found.");
  if (version !== undefined && (!Number.isInteger(Number(version)) || Number(version) < 1)) {
    throw new CompetitionError(400, "Ranking version must be a positive whole number.");
  }
  const selected = version === undefined
    ? await RankingVersion.findOne({ event: event._id }).sort({ version: -1 })
    : await RankingVersion.findOne({ event: event._id, version: Number(version) });
  if (!selected) throw new CompetitionError(404, "Published ranking version not found.");
  return {
    event,
    version: selected.version,
    publishedAt: selected.publishedAt,
    rankings: selected.rankings.map(publicRanking)
  };
}

export async function getPublishedResultVersions({ eventId }) {
  if (!mongoose.isValidObjectId(eventId)) {
    throw new CompetitionError(400, "Invalid event ID.");
  }
  const event = await Event.findOne({
    _id: eventId,
    format: "Competition",
    isPublished: true,
    cancelledAt: null
  }).select("eventCode title");
  if (!event) throw new CompetitionError(404, "Competition results not found.");
  const versions = await RankingVersion.find({ event: event._id })
    .select("version publishedAt source")
    .sort({ version: -1 });
  return { event, versions };
}

export async function getParticipantCompetitionStatus({ eventId, user }) {
  if (!mongoose.isValidObjectId(eventId)) {
    throw new CompetitionError(400, "Invalid event ID.");
  }
  const event = await Event.findOne({ _id: eventId, format: "Competition" });
  if (!event) throw new CompetitionError(404, "Competition not found.");
  const entry = await Registration.findOne({
    event: event._id,
    "members.user": user._id
  }).sort({ submittedAt: -1 });
  if (!entry) throw new CompetitionError(404, "You have no entry in this competition.");
  const attendance = await Attendance.findOne({ event: event._id });
  const snapshot = attendance?.entries.find((item) => String(item.entry) === String(entry._id));
  const eligibility = attendance?.finalizedAt && snapshot
    ? assessTeamEligibility(snapshot)
    : null;
  const ranking = await RankingVersion.findOne({ event: event._id }).sort({ version: -1 });
  const firstRanking = await RankingVersion.findOne({ event: event._id, version: 1 });
  const festival = await Festival.findOne();
  const appealWindowEndsAt = firstRanking
    ? new Date(firstRanking.publishedAt.getTime() + 18 * 60 * 60 * 1000)
    : null;
  const result = ranking?.rankings.find((item) => String(item.entryId) === String(entry._id));
  const appeal = await CompetitionAppeal.findOne({ event: event._id, entry: entry._id });
  return {
    event: { _id: event._id, eventCode: event.eventCode, title: event.title },
    entryId: entry._id,
    teamName: entry.teamName || "",
    isCaptain: String(entry.captain) === String(user._id),
    attendanceFinalized: Boolean(attendance?.finalizedAt),
    eligibility: eligibility
      ? { eligible: eligibility.eligible, reasons: eligibility.reasons }
      : null,
    appealWindowEndsAt,
    appealOpen: Boolean(
      appealWindowEndsAt &&
      festival?.festivalClock < appealWindowEndsAt
    ),
    result: result
      ? {
          version: ranking.version,
          rank: result.rank,
          scores: result.scores,
          total: result.total
        }
      : null,
    appeal
  };
}

export async function submitCompetitionAppeal({
  eventId,
  user,
  criterion,
  grounds
}) {
  if (!scoreCriteria.includes(criterion)) {
    throw new CompetitionError(400, "Choose one valid scoring criterion.");
  }
  if (typeof grounds !== "string" || !grounds.trim()) {
    throw new CompetitionError(400, "Written appeal grounds are required.");
  }
  return inTransaction(async (session) => {
    const event = await getCompetition(eventId, session);
    const entry = await Registration.findOne({
      event: event._id,
      captain: user._id,
      status: { $in: ["confirmed", "withdrawn"] }
    }).session(session);
    if (!entry) throw new CompetitionError(403, "Only the recorded team captain may appeal.");
    const latest = await getLatestRankingVersion(event._id, session);
    if (!latest) throw new CompetitionError(409, "Results must be published before an appeal.");
    if (!latest.rankings.some((item) => String(item.entryId) === String(entry._id))) {
      throw new CompetitionError(409, "Only a ranked team may appeal.");
    }
    const first = await RankingVersion.findOne({
      event: event._id,
      version: 1
    }).session(session);
    const festivalAt = await getFestivalClock(session);
    const appealClosesAt = new Date(first.publishedAt.getTime() + 18 * 60 * 60 * 1000);
    if (festivalAt >= appealClosesAt) {
      throw new CompetitionError(409, "The 18-hour appeal window has closed.");
    }
    const existing = await CompetitionAppeal.findOne({
      event: event._id,
      entry: entry._id
    }).session(session);
    if (existing) {
      if (
        existing.criterion === criterion &&
        existing.grounds === grounds.trim() &&
        String(existing.captain) === String(user._id)
      ) {
        return { appeal: existing, replayed: true };
      }
      throw new CompetitionError(409, "This team has already used its appeal for this competition.");
    }
    const [appeal] = await CompetitionAppeal.create(
      [{
        event: event._id,
        entry: entry._id,
        captain: user._id,
        criterion,
        grounds: grounds.trim(),
        openedAt: festivalAt,
        initialRankingVersion: 1
      }],
      { session }
    );
    return { appeal, replayed: false };
  });
}

export const listPendingAppeals = async () => {
  const appeals = await CompetitionAppeal.find({ status: "pending" })
    .populate("event", "eventCode title")
    .populate("entry", "teamName captain")
    .populate("captain", "name email")
    .sort({ openedAt: 1 });
  return Promise.all(appeals.map(async (appeal) => {
    const ranking = await RankingVersion.findOne({ event: appeal.event._id })
      .sort({ version: -1 })
      .select("version rankings");
    const currentTeam = ranking?.rankings.find(
      (item) => String(item.entryId) === String(appeal.entry._id)
    );
    return {
      ...appeal.toObject(),
      currentRankingVersion: ranking?.version || null,
      currentTeam: currentTeam
        ? {
            rank: currentTeam.rank,
            scores: currentTeam.scores,
            total: currentTeam.total,
            unrounded: currentTeam.unrounded
          }
        : null
    };
  }));
};

export async function decideCompetitionAppeal({
  appealId,
  user,
  decision,
  reason,
  certifiedScore,
  reviewedVersion
}) {
  if (!mongoose.isValidObjectId(appealId)) {
    throw new CompetitionError(400, "Invalid appeal ID.");
  }
  if (!["accepted", "rejected"].includes(decision)) {
    throw new CompetitionError(400, "Decision must be accepted or rejected.");
  }
  if (typeof reason !== "string" || !reason.trim()) {
    throw new CompetitionError(400, "Written decision reasons are required.");
  }
  return inTransaction(async (session) => {
    const appeal = await CompetitionAppeal.findById(appealId).session(session);
    if (!appeal) throw new CompetitionError(404, "Appeal not found.");
    const event = await getCompetition(appeal.event, session);
    const latest = await getLatestRankingVersion(event._id, session);
    if (!latest) throw new CompetitionError(409, "The competition has no published ranking.");

    if (appeal.status !== "pending") {
      const prior = appeal.decisions[appeal.decisions.length - 1];
      if (
        prior?.decision === decision &&
        prior.reason === reason.trim() &&
        prior.certifiedScore === (decision === "accepted" ? Number(certifiedScore) : null)
      ) {
        return { appeal, ranking: latest, replayed: true };
      }
      throw new CompetitionError(409, "This appeal has already been decided.");
    }
    if (Number(reviewedVersion) !== latest.version) {
      throw new CompetitionError(
        409,
        `The ranking changed. Review the appeal against version ${latest.version} before deciding.`
      );
    }
    const ranking = latest.rankings.find(
      (item) => String(item.entryId) === String(appeal.entry)
    );
    if (!ranking) throw new CompetitionError(409, "The appealed team is not in the current ranking.");
    if (decision === "accepted") {
      if (!validateScore(Number(certifiedScore))) {
        throw new CompetitionError(400, "Certified score must be a whole number from 0 to 100.");
      }
      if (Number(certifiedScore) === ranking.unrounded[appeal.criterion]) {
        throw new CompetitionError(400, "The certified score must differ from the current criterion average.");
      }
    }

    const festivalAt = await getFestivalClock(session);
    appeal.status = decision;
    appeal.decisions.push({
      decidedBy: user._id,
      festivalAt,
      rankingVersion: latest.version,
      decision,
      reason: reason.trim(),
      certifiedScore: decision === "accepted" ? Number(certifiedScore) : null
    });
    await appeal.save({ session });

    let newRanking = latest;
    if (decision === "accepted") {
      const priorOverrides = [...latest.overrides];
      priorOverrides.push({
        entryId: String(appeal.entry),
        criterion: appeal.criterion,
        score: Number(certifiedScore),
        appealId: String(appeal._id)
      });
      const rankings = await createRankingsFromSubmittedScores(
        event,
        session,
        priorOverrides
      );
      [newRanking] = await RankingVersion.create(
        [{
          event: event._id,
          version: latest.version + 1,
          publishedAt: festivalAt,
          publishedBy: user._id,
          source: "appeal",
          rankings,
          overrides: priorOverrides
        }],
        { session }
      );
      const previous = new Map(
        latest.rankings.map((item) => [String(item.entryId), item])
      );
      const changedMembers = new Set();
      for (const result of rankings) {
        const old = previous.get(String(result.entryId));
        if (
          !old ||
          old.rank !== result.rank ||
          old.total !== result.total ||
          scoreCriteria.some((criterion) => old.scores[criterion] !== result.scores[criterion])
        ) {
          result.members.forEach((member) => changedMembers.add(String(member)));
        }
      }
      changedMembers.add(String(appeal.captain));
      if (changedMembers.size) {
        await Notification.insertMany(
          [...changedMembers].map((recipient) => ({
            recipient,
            event: event._id,
            action: "Competition ranking updated",
            message: `${event.eventCode}: ranking version ${newRanking.version} changed your team's rank or displayed score.`
          })),
          { session }
        );
      }
    }

    if (decision === "rejected") {
      await Notification.create(
        [{
          recipient: appeal.captain,
          event: event._id,
          entry: appeal.entry,
          action: "Competition appeal rejected",
          message: `${event.eventCode}: your appeal for ${appeal.criterion} was rejected. ${reason.trim()}`
        }],
        { session }
      );
    }

    await AuditLog.create(
      [{
        actor: user._id,
        actorRole: user.role,
        entityType: "appeal",
        entityId: appeal._id,
        action: "appeal_decided",
        festivalAt,
        before: { status: "pending", rankingVersion: latest.version },
        after: {
          status: appeal.status,
          decision,
          reason: reason.trim(),
          certifiedScore: appeal.decisions.at(-1).certifiedScore,
          rankingVersion: newRanking.version
        }
      }],
      { session }
    );
    return { appeal, ranking: newRanking, replayed: false };
  });
}
