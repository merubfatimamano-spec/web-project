import AuditLog from "../models/AuditLog.js";
import Event from "../models/event.js";
import Festival from "../models/festival.js";
import Invitation from "../models/Invitation.js";
import Notification from "../models/Notification.js";
import Registration from "../models/Registration.js";
import Team from "../models/Team.js";
import User from "../models/users.js";
import {
  canConfirmEntry,
  compareEventsForPromotion,
  compareWaitingEntries,
  getDivisionRank
} from "../utils/registrationRules.js";
import { getParticipantSessionConflicts } from "../utils/scheduleConflicts.js";
import { inTransaction } from "./transactionService.js";
import {
  ensureInvoiceForEntry,
  voidInvoiceForWithdrawal
} from "./financeService.js";

export { inTransaction };

const ACTIVE_STATUSES = ["confirmed", "waiting"];
const CONFIRMED_ENTRY_LIMIT = 4;

export class RegistrationError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const requireOpenEvent = (event, festivalClock) => {
  if (!event || !event.isPublished || event.cancelledAt) {
    throw new RegistrationError(404, "Published event not found.");
  }
  if (festivalClock < event.openingTime || festivalClock >= event.closingTime) {
    throw new RegistrationError(400, "Registration is not currently open for this event.");
  }
};

const lockEventQueue = async (eventId, session) => {
  await Event.updateOne(
    { _id: eventId },
    { $inc: { queueRevision: 1 } },
    { session }
  );
};

const lockMemberAccounts = async (memberIds, session) => {
  await User.updateMany(
    { _id: { $in: memberIds } },
    { $inc: { registrationRevision: 1 } },
    { session }
  );
};

const getMemberIds = (entry) =>
  (entry.members || []).map((member) => member.user);

const getConfirmedCount = async (eventId, session) =>
  Registration.countDocuments({
    event: eventId,
    status: "confirmed"
  }).session(session);

const getMemberConfirmedCount = async (memberId, session) => {
  const query = Registration.countDocuments({
    status: "confirmed",
    "members.user": memberId
  });
  if (session) query.session(session);
  return query;
};

const createNotifications = async (
  recipients,
  { event, entry = null, team = null, action, message },
  session
) => {
  const uniqueRecipients = [...new Set(recipients.map(String))];
  if (uniqueRecipients.length === 0) return;

  await Notification.insertMany(
    uniqueRecipients.map((recipient) => ({
      recipient,
      event: event?._id || event || null,
      entry: entry?._id || entry || null,
      team: team?._id || team || null,
      action,
      message
    })),
    { session }
  );
};

const createEntryNotices = (entry, event, action, session, reason = "") =>
  createNotifications(
    getMemberIds(entry),
    {
      event,
      entry,
      team: entry.team,
      action,
      message: `${event.eventCode}: ${action} for ${entry.teamName ? `team ${entry.teamName}` : `entry ${entry._id}`}${reason ? ` — ${reason}` : ""}.`
    },
    session
  );

const getConfirmedCounts = async (memberIds, session) => {
  const counts = new Map();
  for (const memberId of memberIds) {
    const key = String(memberId);
    if (!counts.has(key)) {
      counts.set(key, await getMemberConfirmedCount(memberId, session));
    }
  }
  return counts;
};

const expireInvitations = async (
  filter,
  event,
  session,
  action = "Invitation expired",
  festivalAt = null
) => {
  const invitations = await Invitation.find({
    ...filter,
    status: "pending"
  })
    .populate("team", "name")
    .session(session);
  if (invitations.length === 0) return;

  const clock = festivalAt || (await Festival.findOne().session(session))?.festivalClock;
  if (!clock) throw new RegistrationError(400, "Festival clock is unavailable.");
  await Invitation.updateMany(
    {
      _id: { $in: invitations.map((invitation) => invitation._id) },
      status: "pending"
    },
    { $set: { status: "expired", resolvedAt: clock } },
    { session }
  );

  for (const invitation of invitations) {
    await createNotifications(
      [invitation.recipient, invitation.sender],
      {
        event,
        team: invitation.team,
        action,
        message: `${event.eventCode}: ${action} for team ${invitation.team?.name || invitation.team._id}.`
      },
      session
    );
  }
};

const expireOtherReceivedInvitations = async (
  event,
  memberIds,
  exceptInvitationId,
  session,
  festivalAt
) => {
  const filter = {
    event: event._id,
    recipient: { $in: memberIds }
  };
  if (exceptInvitationId) {
    filter._id = { $ne: exceptInvitationId };
  }
  await expireInvitations(
    filter,
    event,
    session,
    "Invitation expired because you joined a team",
    festivalAt
  );
};

export async function settleWaitingLists(session, festivalClock) {
  const openEvents = await Event.find({
    isPublished: true,
    cancelledAt: null,
    openingTime: { $lte: festivalClock },
    closingTime: { $gt: festivalClock }
  }).session(session);
  openEvents.sort(compareEventsForPromotion);

  for (const event of openEvents) {
    await lockEventQueue(event._id, session);

    let occupancy = await getConfirmedCount(event._id, session);
    if (occupancy >= event.capacity) continue;

    const waitingEntries = await Registration.find({
      event: event._id,
      status: "waiting"
    })
      .sort({ divisionRank: 1, submittedAt: 1, _id: 1 })
      .session(session);

    for (const entry of waitingEntries) {
      if (occupancy >= event.capacity) break;

      const memberIds = getMemberIds(entry);
      await lockMemberAccounts(memberIds, session);
      const confirmedCounts = await getConfirmedCounts(memberIds, session);
      if (!canConfirmEntry(memberIds, confirmedCounts, CONFIRMED_ENTRY_LIMIT)) {
        continue;
      }
      if ((await getParticipantSessionConflicts({ event, memberIds, session })).length) {
        continue;
      }

      const confirmedAt = festivalClock;
      const promoted = await Registration.findOneAndUpdate(
        { _id: entry._id, status: "waiting" },
        { $set: { status: "confirmed", confirmedAt } },
        { new: true, session }
      );
      if (!promoted) continue;

      await ensureInvoiceForEntry(promoted, event, session);
      await AuditLog.create(
        [{
          actor: null,
          actorRole: "system",
          entityType: "registration",
          entityId: promoted._id,
          action: "waiting_entry_promoted",
          festivalAt: festivalClock,
          before: { status: "waiting", confirmedAt: null },
          after: { status: "confirmed", confirmedAt }
        }],
        { session }
      );
      occupancy++;
      for (const memberId of memberIds) {
        const key = String(memberId);
        confirmedCounts.set(key, (confirmedCounts.get(key) || 0) + 1);
      }

      await createEntryNotices(promoted, event, "Entry promoted to confirmed", session);
    }
  }
}

export async function createEntry({ user, eventId, teamId }) {
  return inTransaction(async (session) => {
    const event = await Event.findById(eventId).session(session);
    const festival = await Festival.findOne().session(session);

    if (!festival?.isConfigured) {
      throw new RegistrationError(400, "Festival is not configured.");
    }
    requireOpenEvent(event, festival.festivalClock);
    await lockEventQueue(event._id, session);

    let team = null;
    let memberIds;
    let teamName;
    let captainId = user._id;

    if (event.format === "Workshop") {
      if (teamId) {
        throw new RegistrationError(400, "Workshop entries are individual.");
      }
      memberIds = [user._id];
    } else {
      if (!teamId) {
        throw new RegistrationError(400, "Choose a competition team before submitting the entry.");
      }

      team = await Team.findOne({
        _id: teamId,
        event: event._id
      }).session(session);
      if (!team) {
        throw new RegistrationError(404, "Competition team not found.");
      }
      if (String(team.captain) !== String(user._id)) {
        throw new RegistrationError(403, "Only the team captain may submit an entry.");
      }
      if (team.locked) {
        throw new RegistrationError(400, "This team already has a locked active entry.");
      }
      if (team.members.length < 3 || team.members.length > 5) {
        throw new RegistrationError(400, "Competition teams must have 3 to 5 accepted members.");
      }
      memberIds = team.members;
      captainId = team.captain;
      teamName = team.name;
    }

    await settleWaitingLists(session, festival.festivalClock);

    const duplicate = await Registration.findOne({
      event: event._id,
      status: { $in: ACTIVE_STATUSES },
      "members.user": { $in: memberIds }
    }).session(session);
    if (duplicate) {
      throw new RegistrationError(409, "A team member already has an active entry for this event.");
    }

    await lockMemberAccounts(memberIds, session);
    const users = await User.find({
      _id: { $in: memberIds },
      role: "participant"
    })
      .select("_id academicDivision")
      .session(session);
    if (users.length !== memberIds.length) {
      throw new RegistrationError(400, "Every team member must have a participant account.");
    }

    const captain = users.find((member) => String(member._id) === String(captainId));
    if (!captain) {
      throw new RegistrationError(400, "The team captain must be a registered participant.");
    }

    const occupancy = await getConfirmedCount(event._id, session);
    const confirmedCounts = await getConfirmedCounts(memberIds, session);
    const scheduleConflicts = occupancy < event.capacity
      ? await getParticipantSessionConflicts({ event, memberIds, session })
      : [];
    // A valid claim must be accepted into the queue even when a member's
    // allowance or an existing scheduled session temporarily blocks confirmation.
    const canConfirm =
      occupancy < event.capacity &&
      scheduleConflicts.length === 0 &&
      canConfirmEntry(memberIds, confirmedCounts, CONFIRMED_ENTRY_LIMIT);

    const entry = new Registration({
      participant: captainId,
      event: event._id,
      registrationType: event.format,
      teamName,
      team: team?._id,
      captain: captainId,
      members: users.map((member) => ({
        user: member._id,
        division: member.academicDivision
      })),
      divisionAtSubmission: captain.academicDivision,
      divisionRank: getDivisionRank(captain.academicDivision),
      status: canConfirm ? "confirmed" : "waiting",
      submittedAt: festival.festivalClock,
      confirmedAt: canConfirm ? festival.festivalClock : null
    });
    await entry.save({ session });

    if (canConfirm) {
      await ensureInvoiceForEntry(entry, event, session);
    }

    if (team) {
      team.locked = true;
      await team.save({ session });
      await expireInvitations(
        { event: event._id, team: team._id },
        event,
        session,
        "Invitation expired because the team submitted an entry",
        festival.festivalClock
      );
      await expireOtherReceivedInvitations(event, memberIds, null, session, festival.festivalClock);
    } else {
      await expireOtherReceivedInvitations(event, memberIds, null, session, festival.festivalClock);
    }

    await createEntryNotices(
      entry,
      event,
      canConfirm ? "Entry confirmed" : "Entry added to the waiting list",
      session
    );

    return {
      entry,
      status: entry.status,
      message: canConfirm ? "Entry confirmed." : "Entry added to the waiting list."
    };
  });
}

export async function createTeam({ user, eventId, name }) {
  return inTransaction(async (session) => {
    const event = await Event.findById(eventId).session(session);
    const festival = await Festival.findOne().session(session);
    if (!festival?.isConfigured) {
      throw new RegistrationError(400, "Festival is not configured.");
    }
    requireOpenEvent(event, festival.festivalClock);
    if (event.format !== "Competition") {
      throw new RegistrationError(400, "Teams can only be created for competitions.");
    }
    if (!name?.trim()) {
      throw new RegistrationError(400, "Team name is required.");
    }

    await lockMemberAccounts([user._id], session);
    const activeEntry = await Registration.findOne({
      event: event._id,
      status: { $in: ACTIVE_STATUSES },
      "members.user": user._id
    }).session(session);
    if (activeEntry) {
      throw new RegistrationError(409, "You already have an active entry for this competition.");
    }

    const existingTeam = await Team.findOne({
      event: event._id,
      members: user._id
    }).session(session);
    if (existingTeam) {
      throw new RegistrationError(409, "Leave your existing team before creating or joining another team for this competition.");
    }

    const [team] = await Team.create(
      [{
        event: event._id,
        name: name.trim(),
        captain: user._id,
        members: [user._id]
      }],
      { session }
    );
    await expireOtherReceivedInvitations(event, [user._id], null, session, festival.festivalClock);
    return team;
  });
}

export async function inviteTeamMember({ user, teamId, email }) {
  return inTransaction(async (session) => {
    const team = await Team.findById(teamId).session(session);
    if (!team) throw new RegistrationError(404, "Team not found.");
    if (String(team.captain) !== String(user._id)) {
      throw new RegistrationError(403, "Only the captain may invite team members.");
    }
    if (team.locked) throw new RegistrationError(400, "The team roster is locked.");

    const event = await Event.findById(team.event).session(session);
    const festival = await Festival.findOne().session(session);
    const recipient = await User.findOne({
      email: email?.trim().toLowerCase(),
      role: "participant"
    })
      .select("_id email")
      .session(session);
    if (!festival?.isConfigured) throw new RegistrationError(400, "Festival is not configured.");
    requireOpenEvent(event, festival.festivalClock);
    if (!email?.trim()) throw new RegistrationError(400, "Recipient email is required.");
    if (!recipient) throw new RegistrationError(404, "Participant account not found.");
    if (team.members.length >= 5) throw new RegistrationError(400, "A team may have at most 5 members.");
    if (team.members.some((memberId) => String(memberId) === String(recipient._id))) {
      throw new RegistrationError(409, "This participant is already in the team.");
    }

    const otherTeam = await Team.findOne({
      event: event._id,
      members: recipient._id
    }).session(session);
    if (otherTeam) {
      throw new RegistrationError(409, "This participant already belongs to a team for this competition.");
    }
    const activeEntry = await Registration.findOne({
      event: event._id,
      status: { $in: ACTIVE_STATUSES },
      "members.user": recipient._id
    }).session(session);
    if (activeEntry) throw new RegistrationError(409, "This participant already has an active entry.");

    const existingInvitation = await Invitation.findOne({
      event: event._id,
      recipient: recipient._id,
      status: "pending"
    }).session(session);
    if (existingInvitation) {
      throw new RegistrationError(409, "An outstanding invitation already exists for this participant.");
    }

    const invitation = new Invitation({
      event: event._id,
      team: team._id,
      sender: user._id,
      recipient: recipient._id,
      recipientEmail: recipient.email,
      festivalAt: festival.festivalClock
    });
    await invitation.save({ session });
    await createNotifications(
      [recipient._id],
      {
        event,
        team,
        action: "Team invitation received",
        message: `${event.eventCode}: ${team.name} invited you to join the team.`
      },
      session
    );
    return invitation;
  });
}

export async function respondToInvitation({ user, invitationId, decision }) {
  return inTransaction(async (session) => {
    const invitation = await Invitation.findById(invitationId).session(session);
    if (!invitation) throw new RegistrationError(404, "Invitation not found.");
    if (String(invitation.recipient) !== String(user._id)) {
      throw new RegistrationError(403, "Only the invited participant may respond.");
    }
    if (invitation.status !== "pending") {
      throw new RegistrationError(409, "This invitation is no longer pending.");
    }

    const event = await Event.findById(invitation.event).session(session);
    const festival = await Festival.findOne().session(session);
    const team = await Team.findById(invitation.team).session(session);
    if (!festival?.isConfigured) throw new RegistrationError(400, "Festival is not configured.");
    requireOpenEvent(event, festival.festivalClock);
    if (!team || team.locked) throw new RegistrationError(400, "The team roster is locked or unavailable.");

    if (decision === "decline") {
      invitation.status = "declined";
      invitation.resolvedAt = festival.festivalClock;
      await invitation.save({ session });
      await createNotifications(
        [invitation.sender],
        {
          event,
          team,
          action: "Team invitation declined",
          message: `${event.eventCode}: your invitation to ${invitation.recipientEmail} was declined.`
        },
        session
      );
      return invitation;
    }

    if (decision !== "accept") throw new RegistrationError(400, "Invalid invitation response.");
    if (team.members.length >= 5) throw new RegistrationError(400, "A team may have at most 5 members.");

    await lockMemberAccounts([user._id], session);
    const otherTeam = await Team.findOne({
      event: event._id,
      members: user._id
    }).session(session);
    if (otherTeam) throw new RegistrationError(409, "Leave your current team before accepting this invitation.");

    const activeEntry = await Registration.findOne({
      event: event._id,
      status: { $in: ACTIVE_STATUSES },
      "members.user": user._id
    }).session(session);
    if (activeEntry) throw new RegistrationError(409, "You already have an active entry for this competition.");

    const updatedTeam = await Team.findOneAndUpdate(
      {
        _id: team._id,
        locked: false,
        $expr: { $lt: [{ $size: "$members" }, 5] }
      },
      { $addToSet: { members: user._id } },
      { new: true, session }
    );
    if (!updatedTeam) throw new RegistrationError(409, "The team roster changed; please reload and try again.");

    invitation.status = "accepted";
    invitation.resolvedAt = festival.festivalClock;
    await invitation.save({ session });
    await expireOtherReceivedInvitations(
      event,
      [user._id],
      invitation._id,
      session,
      festival.festivalClock
    );
    await createNotifications(
      [team.captain, user._id],
      {
        event,
        team,
        action: "Team invitation accepted",
        message: `${event.eventCode}: ${user.name} accepted the invitation to ${team.name}.`
      },
      session
    );
    return invitation;
  });
}

export async function revokeInvitation({ user, invitationId }) {
  return inTransaction(async (session) => {
    const invitation = await Invitation.findById(invitationId).session(session);
    if (!invitation) throw new RegistrationError(404, "Invitation not found.");
    const team = await Team.findById(invitation.team).session(session);
    if (!team) throw new RegistrationError(404, "Team not found.");
    if (String(team.captain) !== String(user._id)) {
      throw new RegistrationError(403, "Only the captain may revoke this invitation.");
    }
    if (team.locked || invitation.status !== "pending") {
      throw new RegistrationError(409, "Only outstanding invitations can be revoked.");
    }

    const event = await Event.findById(invitation.event).session(session);
    const festival = await Festival.findOne().session(session);
    if (!festival?.isConfigured) throw new RegistrationError(400, "Festival is not configured.");
    requireOpenEvent(event, festival.festivalClock);

    invitation.status = "revoked";
    invitation.resolvedAt = festival.festivalClock;
    await invitation.save({ session });
    await createNotifications(
      [invitation.recipient],
      {
        event,
        team,
        action: "Team invitation revoked",
        message: `${event.eventCode}: the invitation to ${team.name} was revoked.`
      },
      session
    );
    return invitation;
  });
}

export async function changeTeamMembership({ user, teamId, action, memberId }) {
  return inTransaction(async (session) => {
    const team = await Team.findById(teamId).session(session);
    if (!team) throw new RegistrationError(404, "Team not found.");
    if (team.locked) throw new RegistrationError(400, "The team roster is locked.");

    const event = await Event.findById(team.event).session(session);
    const festival = await Festival.findOne().session(session);
    if (!festival?.isConfigured) throw new RegistrationError(400, "Festival is not configured.");
    requireOpenEvent(event, festival.festivalClock);

    if (action === "transfer") {
      if (String(team.captain) !== String(user._id)) {
        throw new RegistrationError(403, "Only the current captain may transfer leadership.");
      }
      if (!team.members.some((id) => String(id) === String(memberId))) {
        throw new RegistrationError(400, "The new captain must be an accepted team member.");
      }
      team.captain = memberId;
      await team.save({ session });
      await createNotifications(
        team.members,
        {
          event,
          team,
          action: "Team captain transferred",
          message: `${event.eventCode}: captaincy for team ${team.name} was transferred.`
        },
        session
      );
      return team;
    }

    if (action !== "leave") throw new RegistrationError(400, "Invalid team membership action.");
    if (!team.members.some((id) => String(id) === String(user._id))) {
      throw new RegistrationError(403, "You are not a member of this team.");
    }
    if (String(team.captain) === String(user._id)) {
      throw new RegistrationError(400, "Transfer leadership before leaving the team.");
    }
    if (team.members.length <= 1) {
      throw new RegistrationError(400, "A team must retain at least one member.");
    }

    await lockMemberAccounts([user._id], session);
    const previousMembers = [...team.members];
    team.members = team.members.filter((id) => String(id) !== String(user._id));
    await team.save({ session });
    await createNotifications(
      previousMembers,
      {
        event,
        team,
        action: "Team member left",
        message: `${event.eventCode}: ${user.name} left team ${team.name}.`
      },
      session
    );
    return team;
  });
}

export async function withdrawEntry({ user, entryId, reason = "" }) {
  return inTransaction(async (session) => {
    const entry = await Registration.findById(entryId).session(session);
    if (!entry) throw new RegistrationError(404, "Entry not found.");
    const event = await Event.findById(entry.event).session(session);
    const festival = await Festival.findOne().session(session);
    if (!festival?.isConfigured) throw new RegistrationError(400, "Festival is not configured.");
    if (!event) throw new RegistrationError(404, "Event not found.");

    const isEventManager = user.role === "organizer";
    if (user.role === "admin") {
      throw new RegistrationError(403, "Administrators cancel events; only the event owner may withdraw an individual entry.");
    }
    if (isEventManager) {
      if (String(event.organizer) !== String(user._id)) {
        throw new RegistrationError(403, "You may only withdraw entries from your own events.");
      }
    } else if (entry.registrationType === "Workshop") {
      if (!entry.members.some((member) => String(member.user) === String(user._id))) {
        throw new RegistrationError(403, "You may only withdraw your own workshop entry.");
      }
    } else if (String(entry.captain) !== String(user._id)) {
      throw new RegistrationError(403, "Only the recorded team captain may withdraw this entry.");
    }

    if (!ACTIVE_STATUSES.includes(entry.status)) {
      return { entry, alreadyWithdrawn: true };
    }
    if (isEventManager && !reason.trim()) {
      throw new RegistrationError(400, "An event owner must provide a withdrawal reason.");
    }
    if (festival.festivalClock >= event.closingTime) {
      throw new RegistrationError(400, "Entries cannot be withdrawn after registration closes.");
    }

    await lockEventQueue(event._id, session);
    await lockMemberAccounts(getMemberIds(entry), session);
    if (entry.status === "confirmed") {
      await voidInvoiceForWithdrawal({
        entry,
        event,
        user,
        festivalAt: festival.festivalClock,
        session
      });
    }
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

    await createEntryNotices(entry, event, "Entry withdrawn", session, reason.trim());
    await settleWaitingLists(session, festival.festivalClock);
    return { entry, alreadyWithdrawn: false };
  });
}

export async function processClockAdvance(oldTime, newTime, session) {
  const closingEvents = await Event.find({
    isPublished: true,
    cancelledAt: null,
    closingTime: { $gt: oldTime, $lte: newTime }
  })
    .sort({ closingTime: 1, eventCode: 1 })
    .session(session);

  for (const event of closingEvents) {
    await lockEventQueue(event._id, session);

    const waitingEntries = await Registration.find({
      event: event._id,
      status: "waiting"
    }).session(session);
    if (waitingEntries.length > 0) {
      await Registration.updateMany(
        {
          _id: { $in: waitingEntries.map((entry) => entry._id) },
          status: "waiting"
        },
        { $set: { status: "expired" } },
        { session }
      );

      for (const entry of waitingEntries) {
        if (entry.team) {
          await Team.updateOne(
            { _id: entry.team },
            { $set: { locked: false } },
            { session }
          );
        }
        await createEntryNotices(entry, event, "Waiting-list entry expired", session);
      }
    }

    await expireInvitations(
      { event: event._id },
      event,
      session,
      "Competition invitation expired",
      event.closingTime
    );
    await settleWaitingLists(session, event.closingTime);
  }

  await settleWaitingLists(session, newTime);
}

export async function getOrganizerEventClaims({ user, eventId }) {
  const [event, festival] = await Promise.all([
    Event.findById(eventId).populate("organizer", "name email"),
    Festival.findOne()
  ]);
  if (!event) throw new RegistrationError(404, "Event not found.");
  if (!event.organizer) {
    throw new RegistrationError(404, "Event organizer not found.");
  }
  if (user.role !== "admin" && String(event.organizer._id) !== String(user._id)) {
    throw new RegistrationError(403, "You may inspect only your own events.");
  }

  const [entries, occupancy, queueSize] = await Promise.all([
    Registration.find({ event: event._id })
      .populate("members.user", "name email academicDivision")
      .populate("captain", "name email academicDivision")
      .sort({ divisionRank: 1, submittedAt: 1, _id: 1 }),
    Registration.countDocuments({ event: event._id, status: "confirmed" }),
    Registration.countDocuments({ event: event._id, status: "waiting" })
  ]);
  const claims = entries.filter((entry) => entry.status === "waiting");

  const claimsWithBlockers = await Promise.all(
    claims.map(async (entry) => {
      const blockedMembers = [];
      for (const member of entry.members) {
        const [confirmedEntries, scheduleConflicts] = await Promise.all([
          getMemberConfirmedCount(member.user._id),
          getParticipantSessionConflicts({
            event,
            memberIds: [member.user._id],
            session: null
          })
        ]);
        const reasons = [];
        if (confirmedEntries >= CONFIRMED_ENTRY_LIMIT) {
          reasons.push("confirmed-entry-limit");
        }
        if (scheduleConflicts.length) {
          reasons.push("schedule-conflict");
        }
        if (reasons.length) {
          blockedMembers.push({
            user: member.user,
            confirmedEntries,
            limit: CONFIRMED_ENTRY_LIMIT,
            reasons,
            conflictingEvents: scheduleConflicts.map((conflict) => ({
              _id: conflict._id,
              eventCode: conflict.eventCode,
              title: conflict.title,
              schedule: conflict.schedule
            }))
          });
        }
      }
      return { ...entry.toObject(), blockedMembers };
    })
  );

  return {
    event,
    festivalClock: festival?.festivalClock || null,
    capacity: event.capacity,
    occupancy,
    vacancies: Math.max(0, event.capacity - occupancy),
    queueSize,
    entries,
    claims: claimsWithBlockers
  };
}

export async function getParticipantTeams(userId, eventId) {
  const filter = { members: userId };
  if (eventId) filter.event = eventId;
  return Team.find(filter)
    .populate("event", "eventCode title closingTime")
    .populate("captain", "name email")
    .populate("members", "name email academicDivision")
    .sort({ updatedAt: -1 });
}

export async function getParticipantInvitations(userId, direction) {
  const filter =
    direction === "sent" ? { sender: userId } : { recipient: userId };
  return Invitation.find(filter)
    .populate("event", "eventCode title")
    .populate("team", "name")
    .populate("sender", "name email")
    .populate("recipient", "name email")
    .sort({ createdAt: -1 });
}

export async function getParticipantNotifications(userId) {
  const [notifications, unreadCount] = await Promise.all([
    Notification.find({ recipient: userId })
      .populate("event", "eventCode title")
      .sort({ createdAt: -1 }),
    Notification.countDocuments({ recipient: userId, readAt: null })
  ]);
  return { notifications, unreadCount };
}
