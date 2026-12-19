import Event from "../models/event.js";
import Registration from "../models/Registration.js";

export async function getParticipantSessionConflicts({
  event,
  memberIds,
  session
}) {
  if (!event.schedule?.startsAt || !event.schedule?.endsAt || memberIds.length === 0) {
    return [];
  }

  const otherEventIds = await Registration.find({
    event: { $ne: event._id },
    status: "confirmed",
    "members.user": { $in: memberIds }
  })
    .distinct("event")
    .session(session);
  if (otherEventIds.length === 0) return [];

  return Event.find({
    _id: { $in: otherEventIds },
    isPublished: true,
    cancelledAt: null,
    "schedule.startsAt": { $lt: event.schedule.endsAt },
    "schedule.endsAt": { $gt: event.schedule.startsAt }
  })
    .select("_id eventCode title schedule.day schedule.startsAt schedule.endsAt")
    .session(session);
}
