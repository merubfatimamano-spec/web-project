import mongoose from "mongoose";
import AuditLog from "../models/AuditLog.js";
import Registration from "../models/Registration.js";
import Invoice from "../models/Invoice.js";
import PaymentSubmission from "../models/PaymentSubmission.js";
import RefundInstallment from "../models/RefundInstallment.js";
import CompetitionAppeal from "../models/CompetitionAppeal.js";
import Event from "../models/event.js";
import User from "../models/users.js";
import Team from "../models/Team.js";
import Invitation from "../models/Invitation.js";
import Attendance from "../models/Attendance.js";
import CompetitionEvaluation from "../models/CompetitionEvaluation.js";
import RankingVersion from "../models/RankingVersion.js";
import Venue from "../models/Venue.js";

export class AuditError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const PAGE_SIZE = 25;

// Audit rows point at the record that changed. To trace by event we collect the
// ids of every record that belongs to that event (the event itself, its entries,
// invoices, payments, installments and appeals).
export async function collectEventEntityIds(eventId) {
  const [entries, teams, invitations, invoices, appeals, attendance, evaluations, rankings, event] = await Promise.all([
    Registration.find({ event: eventId }).select("_id").lean(),
    Team.find({ event: eventId }).select("_id").lean(),
    Invitation.find({ event: eventId }).select("_id").lean(),
    Invoice.find({ event: eventId }).select("_id").lean(),
    CompetitionAppeal.find({ event: eventId }).select("_id").lean(),
    Attendance.find({ event: eventId }).select("_id").lean(),
    CompetitionEvaluation.find({ event: eventId }).select("_id").lean(),
    RankingVersion.find({ event: eventId }).select("_id").lean(),
    Event.findById(eventId).select("schedule.venue").lean()
  ]);
  const entryIds = entries.map((item) => item._id);
  const invoiceIds = invoices.map((item) => item._id);
  const [payments, installments] = await Promise.all([
    PaymentSubmission.find({ $or: [{ entry: { $in: entryIds } }, { invoice: { $in: invoiceIds } }] }).select("_id").lean(),
    RefundInstallment.find({ $or: [{ entry: { $in: entryIds } }, { invoice: { $in: invoiceIds } }] }).select("_id").lean()
  ]);
  return [
    eventId,
    ...(event?.schedule?.venue ? [event.schedule.venue] : []),
    ...entryIds,
    ...teams.map((item) => item._id),
    ...invitations.map((item) => item._id),
    ...invoiceIds,
    ...payments.map((item) => item._id),
    ...installments.map((item) => item._id),
    ...appeals.map((item) => item._id),
    ...attendance.map((item) => item._id),
    ...evaluations.map((item) => item._id),
    ...rankings.map((item) => item._id)
  ];
}

export const parsePage = (value) => {
  const page = Number(value ?? 1);
  return Number.isInteger(page) && page >= 1 ? page : 1;
};

export async function readAuditTrail({ eventId, eventCode, action, entityType, actorRole, actorId, page }) {
  const filter = {};

  let resolvedEventId = eventId;
  if (!resolvedEventId && eventCode) {
    const event = await Event.findOne({
      eventCode: String(eventCode).trim().toUpperCase()
    }).select("_id");
    if (!event) throw new AuditError(404, "No event has that code.");
    resolvedEventId = event._id;
  }
  if (resolvedEventId) {
    if (!mongoose.isValidObjectId(resolvedEventId)) {
      throw new AuditError(400, "Invalid event ID.");
    }
    filter.entityId = { $in: await collectEventEntityIds(resolvedEventId) };
  }
  if (action) filter.action = String(action).trim();
  if (entityType) filter.entityType = String(entityType).trim();
  if (actorRole) {
    // "system" matches automated actions (no human actor).
    filter.actorRole = String(actorRole).trim().toLowerCase();
  }
  if (actorId) {
    if (!mongoose.isValidObjectId(actorId)) {
      throw new AuditError(400, "Invalid actor ID.");
    }
    filter.actor = actorId;
  }

  const currentPage = parsePage(page);
  const [total, rows] = await Promise.all([
    AuditLog.countDocuments(filter),
    AuditLog.find(filter)
      .sort({ festivalAt: -1, _id: -1 })
      .skip((currentPage - 1) * PAGE_SIZE)
      .limit(PAGE_SIZE)
      .populate("actor", "name email role")
      .lean()
  ]);

  const actions = await AuditLog.distinct("action");

  return {
    total,
    page: currentPage,
    pageSize: PAGE_SIZE,
    totalPages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    availableActions: actions.sort(),
    entries: rows.map((row) => ({
      id: row._id,
      action: row.action,
      entityType: row.entityType,
      entityId: row.entityId,
      festivalAt: row.festivalAt,
      recordedAt: row.createdAt,
      actor: row.actor
        ? { id: row.actor._id, name: row.actor.name, email: row.actor.email, role: row.actor.role }
        : { id: null, name: "System", email: null, role: "system" },
      before: row.before,
      after: row.after
    }))
  };
}
