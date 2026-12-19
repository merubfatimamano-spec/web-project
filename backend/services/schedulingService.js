import mongoose from "mongoose";
import AuditLog from "../models/AuditLog.js";
import CompetitionEvaluation from "../models/CompetitionEvaluation.js";
import Event from "../models/event.js";
import Festival from "../models/festival.js";
import Notification from "../models/Notification.js";
import Registration from "../models/Registration.js";
import User from "../models/users.js";
import Venue from "../models/Venue.js";
import { settleWaitingLists } from "./registrationService.js";
import { inTransaction } from "./transactionService.js";
import {
  getPeakSeatDemand,
  getScheduledSeatDemand,
  validateScheduledSession
} from "../utils/schedulingRules.js";

export class SchedulingError extends Error {
  constructor(status, message, conflicts = []) {
    super(message);
    this.status = status;
    this.conflicts = conflicts;
  }
}

const validateVenueInput = ({ code, name, seatCapacity }) => {
  if (typeof code !== "string" || !/^[A-Za-z0-9]+$/.test(code.trim())) {
    throw new SchedulingError(400, "Venue code must contain only letters and numbers.");
  }
  if (typeof name !== "string" || !name.trim()) {
    throw new SchedulingError(400, "Venue name is required.");
  }
  if (!Number.isInteger(Number(seatCapacity)) || Number(seatCapacity) < 1) {
    throw new SchedulingError(400, "Venue seat capacity must be a positive whole number.");
  }
};

const getPeakDemandForVenue = async (venueId, session) => {
  const events = await Event.find({
    "schedule.venue": venueId,
    cancelledAt: null
  }).session(session);
  return getPeakSeatDemand(
    events.map((event) => ({
      startsAt: event.schedule.startsAt,
      endsAt: event.schedule.endsAt,
      seats: getScheduledSeatDemand(event.format, event.capacity)
    }))
  );
};

export const getVenues = async () =>
  Venue.find().select("-bookingRevision -nameKey").sort({ code: 1 });

export async function createVenue(input) {
  validateVenueInput(input);
  try {
    return await Venue.create({
      code: input.code.trim().toUpperCase(),
      name: input.name.trim(),
      nameKey: input.name.trim().toLowerCase(),
      seatCapacity: Number(input.seatCapacity)
    });
  } catch (error) {
    if (error.code === 11000) {
      throw new SchedulingError(409, "Venue code and name must be unique.");
    }
    throw error;
  }
}

export async function updateVenue(venueId, input) {
  if (!mongoose.isValidObjectId(venueId)) {
    throw new SchedulingError(400, "Invalid venue ID.");
  }
  const allowedFields = ["code", "name", "seatCapacity"];
  const unknownFields = Object.keys(input).filter((field) => !allowedFields.includes(field));
  if (unknownFields.length > 0) {
    throw new SchedulingError(400, `Unsupported venue fields: ${unknownFields.join(", ")}.`);
  }
  if (Object.keys(input).length === 0) {
    throw new SchedulingError(400, "Provide at least one venue field to update.");
  }

  try {
    return await inTransaction(async (session) => {
      await Venue.updateOne(
        { _id: venueId },
        { $inc: { bookingRevision: 1 } },
        { session }
      );
      const venue = await Venue.findById(venueId).session(session);
      if (!venue) throw new SchedulingError(404, "Venue not found.");

      const next = {
        code: input.code === undefined ? venue.code : input.code,
        name: input.name === undefined ? venue.name : input.name,
        seatCapacity: input.seatCapacity === undefined
          ? venue.seatCapacity
          : Number(input.seatCapacity)
      };
      validateVenueInput(next);
      if (next.seatCapacity < await getPeakDemandForVenue(venue._id, session)) {
        throw new SchedulingError(
          409,
          "Venue capacity cannot be reduced below its current scheduled seat demand."
        );
      }

      venue.code = next.code.trim().toUpperCase();
      venue.name = next.name.trim();
      venue.nameKey = next.name.trim().toLowerCase();
      venue.seatCapacity = next.seatCapacity;
      await venue.save({ session });
      return venue;
    });
  } catch (error) {
    if (error.code === 11000) {
      throw new SchedulingError(409, "Venue code and name must be unique.");
    }
    throw error;
  }
}

export async function deleteVenue(venueId) {
  if (!mongoose.isValidObjectId(venueId)) {
    throw new SchedulingError(400, "Invalid venue ID.");
  }
  return inTransaction(async (session) => {
    await Venue.updateOne(
      { _id: venueId },
      { $inc: { bookingRevision: 1 } },
      { session }
    );
    const venue = await Venue.findById(venueId).session(session);
    if (!venue) throw new SchedulingError(404, "Venue not found.");
    const allocated = await Event.exists({
      "schedule.venue": venue._id,
      cancelledAt: null
    }).session(session);
    if (allocated) {
      throw new SchedulingError(409, "A venue with scheduled events cannot be deleted.");
    }
    await Venue.deleteOne({ _id: venue._id }, { session });
    return { deleted: true };
  });
}

const getConfirmedMemberIds = async (eventId, session) => {
  const entries = await Registration.find({
    event: eventId,
    status: "confirmed"
  })
    .select("members.user")
    .session(session);
  return [...new Set(entries.flatMap((entry) => entry.members.map((member) => String(member.user))))];
};

const getOverlapEvents = (query, session) => {
  const { startsAt, endsAt, ...filter } = query;
  return Event.find({
    ...filter,
    isPublished: true,
    cancelledAt: null,
    "schedule.startsAt": { $lt: endsAt },
    "schedule.endsAt": { $gt: startsAt }
  })
    .select("_id eventCode title schedule")
    .populate("schedule.venue", "code name")
    .session(session);
};

const toConflict = (type, event) => ({
  type,
  eventId: event._id,
  eventCode: event.eventCode,
  title: event.title,
  day: event.schedule.day,
  venue: event.schedule.venue
    ? { code: event.schedule.venue.code, name: event.schedule.venue.name }
    : null,
  startsAt: event.schedule.startsAt,
  endsAt: event.schedule.endsAt
});

export async function setEventSchedule({
  eventId,
  user,
  day,
  venueId,
  startsAt,
  endsAt,
  judgeIds = [],
  expectedVersion
}) {
  if (!mongoose.isValidObjectId(eventId) || !mongoose.isValidObjectId(venueId)) {
    throw new SchedulingError(400, "Invalid event or venue ID.");
  }
  if (!Number.isInteger(expectedVersion) || expectedVersion < 0) {
    throw new SchedulingError(400, "A valid expected schedule version is required.");
  }

  return inTransaction(async (session) => {
    const event = await Event.findById(eventId).session(session);
    if (!event) throw new SchedulingError(404, "Event not found.");
    if (event.organizer.toString() !== user._id.toString()) {
      throw new SchedulingError(403, "You may schedule only your own events.");
    }
    if (!event.isPublished) {
      throw new SchedulingError(400, "Publish the event before assigning a session.");
    }
    if (event.cancelledAt) {
      throw new SchedulingError(409, "A cancelled event cannot be scheduled.");
    }
    if (event.attendanceOpenedAt) {
      throw new SchedulingError(409, "The schedule is locked after attendance opens.");
    }
    if (event.scheduleVersion !== expectedVersion) {
      throw new SchedulingError(409, "The schedule changed. Reload the event and try again.");
    }

    const festival = await Festival.findOne().session(session);
    if (!festival?.isConfigured) {
      throw new SchedulingError(400, "Festival is not configured.");
    }
    const dateError = validateScheduledSession({
      firstDate: festival.firstDate,
      day,
      startsAt,
      endsAt
    });
    if (dateError) throw new SchedulingError(400, dateError);

    const venue = await Venue.findById(venueId).session(session);
    if (!venue) throw new SchedulingError(404, "Venue not found.");
    const seatDemand = getScheduledSeatDemand(event.format, event.capacity);
    if (seatDemand === null) {
      throw new SchedulingError(400, "Unsupported event format.");
    }
    if (seatDemand > venue.seatCapacity) {
      throw new SchedulingError(
        400,
        `This event requires ${seatDemand} seats; the selected venue has ${venue.seatCapacity}.`
      );
    }

    if (!Array.isArray(judgeIds)) {
      throw new SchedulingError(400, "Judge IDs must be provided as a list.");
    }
    const normalizedJudgeIds = [...new Set(judgeIds.map(String))];
    const hasSubmittedEvaluation = await CompetitionEvaluation.exists({
      event: event._id,
      "submissions.0": { $exists: true }
    }).session(session);
    if (hasSubmittedEvaluation) {
      const currentJudgeIds = (event.schedule?.judges || []).map(String).sort();
      const nextJudgeIds = [...normalizedJudgeIds].sort();
      if (
        currentJudgeIds.length !== nextJudgeIds.length ||
        currentJudgeIds.some((judgeId, index) => judgeId !== nextJudgeIds[index])
      ) {
        throw new SchedulingError(
          409,
          "Judge assignments are fixed after the first evaluation submission."
        );
      }
    }
    if (event.format === "Competition" && normalizedJudgeIds.length !== 3) {
      throw new SchedulingError(400, "A scheduled competition requires exactly three distinct judges.");
    }
    if (event.format === "Workshop" && normalizedJudgeIds.length !== 0) {
      throw new SchedulingError(400, "Workshops do not have assigned judges.");
    }
    if (normalizedJudgeIds.some((id) => !mongoose.isValidObjectId(id))) {
      throw new SchedulingError(400, "Invalid judge ID.");
    }

    const judges = normalizedJudgeIds.length
      ? await User.find({
          _id: { $in: normalizedJudgeIds },
          role: "judge"
        }).select("_id").session(session)
      : [];
    if (judges.length !== normalizedJudgeIds.length) {
      throw new SchedulingError(400, "Every assigned judge must have a judge account.");
    }

    const memberIds = await getConfirmedMemberIds(event._id, session);
    const resourceIds = [...new Set([...memberIds, ...normalizedJudgeIds])];
    await Venue.updateOne(
      { _id: venue._id },
      { $inc: { bookingRevision: 1 } },
      { session }
    );
    if (resourceIds.length) {
      await User.updateMany(
        { _id: { $in: resourceIds } },
        { $inc: { scheduleRevision: 1 } },
        { session }
      );
    }

    const sessionWindow = {
      startsAt: new Date(startsAt),
      endsAt: new Date(endsAt)
    };
    const overlaps = {
      startsAt: sessionWindow.startsAt,
      endsAt: sessionWindow.endsAt
    };
    const venueEvents = await getOverlapEvents({
      "schedule.venue": venue._id,
      _id: { $ne: event._id },
      ...overlaps
    }, session);

    const memberEntries = memberIds.length
      ? await Registration.find({
          event: { $ne: event._id },
          status: "confirmed",
          "members.user": { $in: memberIds }
        }).distinct("event").session(session)
      : [];
    const participantEvents = memberEntries.length
      ? await getOverlapEvents({
          _id: { $in: memberEntries },
          ...overlaps
        }, session)
      : [];
    const judgeEvents = normalizedJudgeIds.length
      ? await getOverlapEvents({
          "schedule.judges": { $in: normalizedJudgeIds },
          _id: { $ne: event._id },
          ...overlaps
        }, session)
      : [];

    const conflicts = [
      ...venueEvents.map((item) => toConflict("venue", item)),
      ...participantEvents.map((item) => toConflict("participant", item)),
      ...judgeEvents.map((item) => toConflict("judge", item))
    ];
    if (conflicts.length) {
      throw new SchedulingError(
        409,
        "The proposed session conflicts with an existing booking.",
        conflicts
      );
    }

    const before = event.schedule?.venue
      ? {
          day: event.schedule.day,
          venue: event.schedule.venue,
          startsAt: event.schedule.startsAt,
          endsAt: event.schedule.endsAt,
          judges: event.schedule.judges
        }
      : null;
    const nextVersion = expectedVersion + 1;
    const schedule = {
      day,
      venue: venue._id,
      startsAt: sessionWindow.startsAt,
      endsAt: sessionWindow.endsAt,
      judges: normalizedJudgeIds
    };
    const updated = await Event.findOneAndUpdate(
      { _id: event._id, scheduleVersion: expectedVersion },
      {
        $set: { schedule },
        $inc: { scheduleVersion: 1 }
      },
      { new: true, runValidators: true, session }
    ).populate("schedule.venue", "code name seatCapacity");
    if (!updated) {
      throw new SchedulingError(409, "The schedule changed. Reload the event and try again.");
    }

    await settleWaitingLists(session, festival.festivalClock);
    const recipients = await getConfirmedMemberIds(event._id, session);
    if (recipients.length) {
      const action = before ? "Event session moved" : "Event session assigned";
      await Notification.insertMany(
        recipients.map((recipient) => ({
          recipient,
          event: event._id,
          action,
          message: `${event.eventCode}: session ${before ? "moved" : "assigned"} to day ${day} at ${venue.name}.`
        })),
        { session }
      );
    }

    await AuditLog.create(
      [{
        actor: user._id,
        actorRole: user.role,
        entityType: "event",
        entityId: event._id,
        action: before ? "schedule_moved" : "schedule_assigned",
        festivalAt: festival.festivalClock,
        before,
        after: schedule
      }],
      { session }
    );

    return { event: updated, scheduleVersion: nextVersion };
  });
}

export async function getEventSchedule({ eventId, user = null }) {
  if (!mongoose.isValidObjectId(eventId)) {
    throw new SchedulingError(400, "Invalid event ID.");
  }
  const event = await Event.findById(eventId)
    .populate("schedule.venue", "code name seatCapacity")
    .populate("organizer", "name");
  if (!event || (!event.isPublished && user?.role !== "admin" &&
      String(event.organizer?._id || event.organizer) !== String(user?._id))) {
    throw new SchedulingError(404, "Event not found.");
  }
  const schedule = event.schedule?.venue
    ? {
        day: event.schedule.day,
        venue: event.schedule.venue,
        startsAt: event.schedule.startsAt,
        endsAt: event.schedule.endsAt,
        version: event.scheduleVersion
      }
    : null;
  return { eventId: event._id, eventCode: event.eventCode, schedule };
}
