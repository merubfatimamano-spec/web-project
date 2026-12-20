import dotenv from "dotenv";
import mongoose from "mongoose";

dotenv.config();
import Event from "../models/event.js";
import Registration from "../models/Registration.js";
import Team from "../models/Team.js";
import Invitation from "../models/Invitation.js";
import Notification from "../models/Notification.js";
import User from "../models/users.js";
import { getDivisionRank } from "../utils/registrationRules.js";

if (!process.env.MONGO_URI) {
  throw new Error("MONGO_URI must be set in backend/.env or the process environment.");
}

const migrateLegacyRegistrations = async () => {
  await mongoose.connect(process.env.MONGO_URI, { autoIndex: false });
  const collection = Registration.collection;
  const legacyRecords = await collection.find({
    $or: [
      { status: { $exists: false } },
      { members: { $exists: false } },
      { divisionAtSubmission: { $exists: false } },
      { divisionRank: { $exists: false } }
    ]
  }).toArray();

  for (const record of legacyRecords) {
    const participant = await User.findById(record.participant).select("_id academicDivision");
    const event = await Event.findById(record.event).select("_id format");
    if (!participant || !event || !["A", "B", "C"].includes(participant.academicDivision)) {
      throw new Error(`Cannot safely migrate registration ${record._id}: participant, event, or division is missing.`);
    }

    const members = record.members?.length
      ? record.members
      : [{ user: participant._id, division: participant.academicDivision }];
    const hasValidCompetitionRoster =
      event.format !== "Competition" || (members.length >= 3 && members.length <= 5);
    const status = hasValidCompetitionRoster
      ? record.status || "confirmed"
      : "legacy";
    const captain = record.captain || record.participant;
    await collection.updateOne(
      { _id: record._id },
      {
        $set: {
          registrationType: event.format,
          members,
          captain,
          divisionAtSubmission: record.divisionAtSubmission || participant.academicDivision,
          divisionRank: record.divisionRank ?? getDivisionRank(participant.academicDivision),
          status,
          submittedAt: record.submittedAt || record.createdAt || new Date(),
          confirmedAt: record.confirmedAt ||
            (status === "confirmed" ? record.createdAt || new Date() : null)
        }
      }
    );
  }

  const duplicateActiveMember = await collection.aggregate([
    { $match: { status: { $in: ["confirmed", "waiting"] } } },
    { $unwind: "$members" },
    {
      $group: {
        _id: { event: "$event", member: "$members.user" },
        count: { $sum: 1 }
      }
    },
    { $match: { count: { $gt: 1 } } },
    { $limit: 1 }
  ]).toArray();
  if (duplicateActiveMember.length > 0) {
    throw new Error("Active entries contain duplicate event/member pairs; resolve them before index migration.");
  }

  const indexes = await collection.indexes();
  const legacyIndex = indexes.find((index) =>
    index.unique &&
    Object.keys(index.key).join(",") === "participant,event"
  );
  if (legacyIndex) await collection.dropIndex(legacyIndex.name);
  const invitationIndexes = await Invitation.collection.indexes();
  const obsoleteInvitationIndex = invitationIndexes.find((index) =>
    index.unique &&
    Object.keys(index.key).join(",") === "team,recipient"
  );
  if (obsoleteInvitationIndex) {
    await Invitation.collection.dropIndex(obsoleteInvitationIndex.name);
  }

  const duplicatePendingInvitation = await Invitation.collection.aggregate([
    { $match: { status: "pending" } },
    {
      $group: {
        _id: { event: "$event", recipient: "$recipient" },
        count: { $sum: 1 }
      }
    },
    { $match: { count: { $gt: 1 } } },
    { $limit: 1 }
  ]).toArray();
  if (duplicatePendingInvitation.length > 0) {
    throw new Error("Pending invitations contain duplicate event/recipient pairs; resolve them before index migration.");
  }

  await Registration.createIndexes();
  await Team.createIndexes();
  await Invitation.createIndexes();
  await Notification.createIndexes();
  console.log(`Migrated ${legacyRecords.length} legacy registrations and refreshed Task 2 indexes.`);
};

migrateLegacyRegistrations()
  .catch((error) => {
    console.error("Task 2 migration failed:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
