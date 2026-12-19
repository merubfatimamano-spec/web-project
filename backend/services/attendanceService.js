import mongoose from "mongoose";
import Attendance from "../models/Attendance.js";
import Event from "../models/event.js";
import Festival from "../models/festival.js";
import Invoice from "../models/Invoice.js";
import Registration from "../models/Registration.js";
import Venue from "../models/Venue.js";
import { ensureInvoiceForEntry } from "./financeService.js";
import { inTransaction } from "./transactionService.js";

export class AttendanceError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const isOwner = (event, user) =>
  user.role === "admin" || String(event.organizer) === String(user._id);

export async function openEventAttendance({ eventId, user }) {
  if (!mongoose.isValidObjectId(eventId)) {
    throw new AttendanceError(400, "Invalid event ID.");
  }

  return inTransaction(async (session) => {
    const event = await Event.findById(eventId).session(session);
    if (!event) throw new AttendanceError(404, "Event not found.");
    if (!isOwner(event, user)) {
      throw new AttendanceError(403, "You may open attendance only for your own event.");
    }

    const existing = await Attendance.findOne({ event: event._id }).session(session);
    if (existing) return { attendance: existing, replayed: true };
    if (event.cancelledAt) {
      throw new AttendanceError(409, "Attendance cannot be opened for a cancelled event.");
    }
    if (!event.isPublished || !event.schedule?.venue || !event.schedule?.startsAt) {
      throw new AttendanceError(409, "Publish and schedule the event before opening attendance.");
    }

    const festival = await Festival.findOne().session(session);
    if (!festival?.isConfigured) {
      throw new AttendanceError(400, "Festival is not configured.");
    }
    if (festival.festivalClock < event.closingTime) {
      throw new AttendanceError(409, "Attendance can open only after registration closes.");
    }

    const venue = await Venue.findById(event.schedule.venue).session(session);
    if (!venue) throw new AttendanceError(409, "The scheduled venue no longer exists.");
    const entries = await Registration.find({
      event: event._id,
      status: "confirmed"
    }).session(session);

    for (const entry of entries) {
      await ensureInvoiceForEntry(entry, event, session);
    }

    const [attendance] = await Attendance.create(
      [{
        event: event._id,
        openedAt: festival.festivalClock,
        scheduleSnapshot: {
          day: event.schedule.day,
          venueCode: venue.code,
          venueName: venue.name,
          startsAt: event.schedule.startsAt,
          endsAt: event.schedule.endsAt
        },
        entries: entries.map((entry) => ({
          entry: entry._id,
          captain: entry.captain || entry.participant,
          teamName: entry.teamName || "",
          members: [...new Map(
            entry.members.map((member) => [String(member.user), {
              user: member.user,
              present: null
            }])
          ).values()]
        }))
      }],
      { session }
    );
    event.attendanceOpenedAt = festival.festivalClock;
    await event.save({ session });
    return { attendance, replayed: false };
  });
}

export async function recordAttendance({ eventId, user, decisions, finalize = false }) {
  if (!mongoose.isValidObjectId(eventId)) {
    throw new AttendanceError(400, "Invalid event ID.");
  }
  if (!Array.isArray(decisions)) {
    throw new AttendanceError(400, "Attendance decisions must be a list.");
  }

  return inTransaction(async (session) => {
    const event = await Event.findById(eventId).session(session);
    if (!event) throw new AttendanceError(404, "Event not found.");
    if (!isOwner(event, user)) {
      throw new AttendanceError(403, "You may record attendance only for your own event.");
    }
    const attendance = await Attendance.findOne({ event: event._id }).session(session);
    if (!attendance) throw new AttendanceError(404, "Attendance has not been opened.");
    if (attendance.finalizedAt) {
      return { attendance, replayed: true };
    }

    const decisionKeys = new Set();
    for (const decision of decisions) {
      const entry = attendance.entries.find(
        (item) => String(item.entry) === String(decision.entryId)
      );
      if (!entry || !mongoose.isValidObjectId(decision.memberId)) {
        throw new AttendanceError(400, "An attendance decision references an unknown member or entry.");
      }
      if (typeof decision.present !== "boolean") {
        throw new AttendanceError(400, "Each attendance decision must be Present or Absent.");
      }
      const key = `${decision.entryId}:${decision.memberId}`;
      if (decisionKeys.has(key)) {
        throw new AttendanceError(400, "Duplicate attendance decisions are not allowed.");
      }
      decisionKeys.add(key);

      const member = entry.members.find(
        (item) => String(item.user) === String(decision.memberId)
      );
      if (!member) {
        throw new AttendanceError(400, "The selected member is not in the attendance snapshot.");
      }
      if (decision.present) {
        const invoice = await Invoice.findOne({ entry: entry.entry }).session(session);
        if (invoice?.status !== "settled") {
          throw new AttendanceError(409, "Only members of fully settled entries may be marked present.");
        }
      }
      member.present = decision.present;
    }

    if (finalize) {
      const incomplete = attendance.entries.some((entry) =>
        entry.members.some((member) => member.present === null)
      );
      if (incomplete) {
        throw new AttendanceError(409, "Every confirmed member needs a Present or Absent decision before finalization.");
      }
      const festival = await Festival.findOne().session(session);
      if (!festival?.isConfigured) {
        throw new AttendanceError(400, "Festival is not configured.");
      }
      attendance.finalizedAt = festival.festivalClock;
      attendance.finalizedBy = user._id;
    }

    await attendance.save({ session });
    return { attendance, replayed: false };
  });
}

export async function getEventAttendance({ eventId, user }) {
  if (!mongoose.isValidObjectId(eventId)) {
    throw new AttendanceError(400, "Invalid event ID.");
  }
  const event = await Event.findById(eventId);
  if (!event) throw new AttendanceError(404, "Event not found.");
  if (!isOwner(event, user)) {
    throw new AttendanceError(403, "You may view attendance only for your own event.");
  }
  return Attendance.findOne({ event: event._id })
    .populate("entries.captain", "name email")
    .populate("entries.members.user", "name email")
    .sort({ openedAt: -1 });
}
