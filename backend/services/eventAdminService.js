import mongoose from "mongoose";
import AuditLog from "../models/AuditLog.js";
import Event from "../models/event.js";
import Festival from "../models/festival.js";
import Invitation from "../models/Invitation.js";
import Notification from "../models/Notification.js";
import Registration from "../models/Registration.js";
import Team from "../models/Team.js";
import User from "../models/users.js";
import Venue from "../models/Venue.js";
import { applyEventCancellationInvoices, ensureInvoiceForEntry } from "./financeService.js";
import { inTransaction } from "./transactionService.js";
import { settleWaitingLists } from "./registrationService.js";

export class EventAdminError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export async function cancelEvent({ eventId, user, reason }) {
  if (!mongoose.isValidObjectId(eventId)) {
    throw new EventAdminError(400, "Invalid event ID.");
  }
  if (typeof reason !== "string" || !reason.trim()) {
    throw new EventAdminError(400, "A cancellation reason is required.");
  }

  return inTransaction(async (session) => {
    const event = await Event.findById(eventId).session(session);
    if (!event) throw new EventAdminError(404, "Event not found.");
    if (event.cancelledAt) return { event, replayed: true };
    if (!event.isPublished) {
      throw new EventAdminError(409, "Only published events can be cancelled.");
    }
    if (event.attendanceOpenedAt) {
      throw new EventAdminError(409, "An event cannot be cancelled after attendance opens.");
    }

    const festival = await Festival.findOne().session(session);
    if (!festival?.isConfigured) {
      throw new EventAdminError(400, "Festival is not configured.");
    }
    const beforeSchedule = event.schedule?.venue
      ? {
          day: event.schedule.day,
          venue: event.schedule.venue,
          startsAt: event.schedule.startsAt,
          endsAt: event.schedule.endsAt,
          judges: event.schedule.judges
        }
      : null;
    const entries = await Registration.find({ event: event._id }).session(session);
    const affectedEntries = entries.filter((entry) =>
      ["confirmed", "waiting", "withdrawn"].includes(entry.status)
    );

    for (const entry of affectedEntries) {
      if (entry.confirmedAt && ["confirmed", "withdrawn"].includes(entry.status)) {
        await ensureInvoiceForEntry(entry, event, session);
      }
    }

    const memberIds = [...new Set(
      affectedEntries.flatMap((entry) => entry.members.map((member) => String(member.user)))
    )];
    if (event.schedule?.venue) {
      await Venue.updateOne(
        { _id: event.schedule.venue },
        { $inc: { bookingRevision: 1 } },
        { session }
      );
    }
    const resourceIds = [...new Set([
      ...memberIds,
      ...(event.schedule?.judges || []).map(String)
    ])];
    if (resourceIds.length) {
      await User.updateMany(
        { _id: { $in: resourceIds } },
        { $inc: { scheduleRevision: 1 } },
        { session }
      );
    }

    for (const entry of affectedEntries) {
      if (!["confirmed", "waiting"].includes(entry.status)) continue;
      entry.status = "withdrawn";
      entry.withdrawalReason = reason.trim();
      await entry.save({ session });
      if (entry.team) {
        await Team.updateOne(
          { _id: entry.team },
          { $set: { locked: false } },
          { session }
        );
      }
    }

    const pendingInvitations = await Invitation.find({
      event: event._id,
      status: "pending"
    }).session(session);
    if (pendingInvitations.length) {
      await Invitation.updateMany(
        {
          _id: { $in: pendingInvitations.map((invitation) => invitation._id) },
          status: "pending"
        },
        { $set: { status: "expired", resolvedAt: festival.festivalClock } },
        { session }
      );
      const invitationRecipients = [...new Set(
        pendingInvitations.flatMap((invitation) => [
          String(invitation.sender),
          String(invitation.recipient)
        ])
      )];
      await Notification.insertMany(
        invitationRecipients.map((recipient) => ({
          recipient,
          event: event._id,
          action: "Event cancelled",
          message: `${event.eventCode}: the event was cancelled and pending team invitations were ended.`
        })),
        { session }
      );
    }

    await applyEventCancellationInvoices({
      eventId: event._id,
      user,
      festivalAt: festival.festivalClock,
      session
    });

    const recipients = [...new Set(
      affectedEntries.flatMap((entry) => entry.members.map((member) => String(member.user)))
    )];
    if (recipients.length) {
      await Notification.insertMany(
        recipients.map((recipient) => ({
          recipient,
          event: event._id,
          action: "Event cancelled",
          message: `${event.eventCode}: ${reason.trim()}`
        })),
        { session }
      );
    }

    event.cancelledAt = festival.festivalClock;
    event.cancellationReason = reason.trim();
    event.schedule = {
      day: null,
      venue: null,
      startsAt: null,
      endsAt: null,
      judges: []
    };
    event.scheduleVersion += 1;
    await event.save({ session });
    await settleWaitingLists(session, festival.festivalClock);

    await AuditLog.create(
      [{
        actor: user._id,
        actorRole: user.role,
        entityType: "event",
        entityId: event._id,
        action: "event_cancelled",
        festivalAt: festival.festivalClock,
        before: { schedule: beforeSchedule, cancelledAt: null },
        after: {
          schedule: null,
          cancelledAt: event.cancelledAt,
          cancellationReason: event.cancellationReason
        }
      }],
      { session }
    );

    return { event, replayed: false };
  });
}
