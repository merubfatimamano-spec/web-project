import Event from "../models/event.js";
import Invitation from "../models/Invitation.js";
import Notification from "../models/Notification.js";
import Registration from "../models/Registration.js";
import {
  changeTeamMembership,
  createEntry,
  createTeam,
  getOrganizerEventClaims,
  getParticipantInvitations,
  getParticipantNotifications,
  getParticipantTeams,
  inviteTeamMember,
  RegistrationError,
  respondToInvitation,
  revokeInvitation,
  withdrawEntry
} from "../services/registrationService.js";

const respondWithError = (res, error, fallbackMessage) => {
  if (error.code === 11000) {
    return res.status(409).json({
      message: "This action conflicts with an existing active entry or invitation."
    });
  }
  const status = error instanceof RegistrationError ? error.status : 500;
  return res.status(status).json({
    message: error.message || fallbackMessage
  });
};

export const registerForEvent = async (req, res) => {
  try {
    const result = await createEntry({
      user: req.user,
      eventId: req.body.eventId,
      teamId: req.body.teamId
    });
    res.status(201).json(result);
  } catch (error) {
    respondWithError(res, error, "Registration failed.");
  }
};

export const getMyRegistrations = async (req, res) => {
  try {
    const registrations = await Registration.find({
      $or: [
        { "members.user": req.user._id },
        { participant: req.user._id }
      ]
    })
    .populate({
      path: "event",
      select: "eventCode title format fee capacity openingTime closingTime schedule.day schedule.venue schedule.startsAt schedule.endsAt scheduleVersion cancelledAt",
      populate: {
        path: "schedule.venue",
        select: "code name"
      }
    })
      .populate("team", "name captain")
      .populate("captain", "name email")
      .populate("members.user", "name email university academicDivision")
      .sort({ submittedAt: -1, createdAt: -1 });

    res.status(200).json({
      count: registrations.length,
      registrations: registrations.map((registration) => ({
        ...registration.toObject(),
        status: registration.status || "confirmed"
      }))
    });
  } catch (error) {
    respondWithError(res, error, "Failed to get registrations.");
  }
};

export const getEventRegistrationStatus = async (req, res) => {
  try {
    const event = await Event.findById(req.params.eventId);
    if (!event || !event.isPublished) {
      return res.status(404).json({ message: "Published event not found." });
    }

    const [occupancy, queueSize, registration] = await Promise.all([
      Registration.countDocuments({ event: event._id, status: "confirmed" }),
      Registration.countDocuments({ event: event._id, status: "waiting" }),
      Registration.findOne({
        event: event._id,
        status: { $in: ["confirmed", "waiting"] },
        "members.user": req.user._id
      }).select("_id status submittedAt confirmedAt")
    ]);

    res.status(200).json({
      eventId: event._id,
      capacity: event.capacity,
      occupancy,
      vacancies: Math.max(0, event.capacity - occupancy),
      queueSize,
      registration
    });
  } catch (error) {
    respondWithError(res, error, "Failed to get event registration status.");
  }
};

export const createCompetitionTeam = async (req, res) => {
  try {
    const team = await createTeam({
      user: req.user,
      eventId: req.body.eventId,
      name: req.body.name
    });
    res.status(201).json({ message: "Team created.", team });
  } catch (error) {
    respondWithError(res, error, "Failed to create team.");
  }
};

export const getMyTeams = async (req, res) => {
  try {
    const teams = await getParticipantTeams(req.user._id, req.query.eventId);
    const result = await Promise.all(
      teams.map(async (team) => {
        const [entry, invitations] = await Promise.all([
          Registration.findOne({
            team: team._id,
            status: { $in: ["confirmed", "waiting"] }
          }).select("_id status submittedAt confirmedAt"),
          Invitation.find({
            team: team._id,
            status: "pending"
          })
            .populate("recipient", "name email")
            .populate("sender", "name email")
            .sort({ createdAt: 1 })
        ]);
        return {
          ...team.toObject(),
          registrationStatus: entry?.status || null,
          entryId: entry?._id || null,
          outstandingInvitations: invitations
        };
      })
    );
    res.status(200).json({ count: result.length, teams: result });
  } catch (error) {
    respondWithError(res, error, "Failed to get teams.");
  }
};

export const inviteMember = async (req, res) => {
  try {
    const invitation = await inviteTeamMember({
      user: req.user,
      teamId: req.params.teamId,
      email: req.body.email
    });
    res.status(201).json({ message: "Invitation sent.", invitation });
  } catch (error) {
    respondWithError(res, error, "Failed to send invitation.");
  }
};

export const acceptInvitation = async (req, res) => {
  try {
    const invitation = await respondToInvitation({
      user: req.user,
      invitationId: req.params.invitationId,
      decision: "accept"
    });
    res.status(200).json({ message: "Invitation accepted.", invitation });
  } catch (error) {
    respondWithError(res, error, "Failed to accept invitation.");
  }
};

export const declineInvitation = async (req, res) => {
  try {
    const invitation = await respondToInvitation({
      user: req.user,
      invitationId: req.params.invitationId,
      decision: "decline"
    });
    res.status(200).json({ message: "Invitation declined.", invitation });
  } catch (error) {
    respondWithError(res, error, "Failed to decline invitation.");
  }
};

export const revokeTeamInvitation = async (req, res) => {
  try {
    const invitation = await revokeInvitation({
      user: req.user,
      invitationId: req.params.invitationId
    });
    res.status(200).json({ message: "Invitation revoked.", invitation });
  } catch (error) {
    respondWithError(res, error, "Failed to revoke invitation.");
  }
};

export const getMyInvitations = async (req, res) => {
  try {
    const [received, sent] = await Promise.all([
      getParticipantInvitations(req.user._id, "received"),
      getParticipantInvitations(req.user._id, "sent")
    ]);
    res.status(200).json({ received, sent });
  } catch (error) {
    respondWithError(res, error, "Failed to get invitations.");
  }
};

export const teamMembershipAction = async (req, res) => {
  try {
    const team = await changeTeamMembership({
      user: req.user,
      teamId: req.params.teamId,
      action: req.params.action,
      memberId: req.body.memberId
    });
    res.status(200).json({ message: "Team membership updated.", team });
  } catch (error) {
    respondWithError(res, error, "Failed to update team membership.");
  }
};

export const withdrawRegistration = async (req, res) => {
  try {
    const result = await withdrawEntry({
      user: req.user,
      entryId: req.params.entryId,
      reason: req.body.reason || ""
    });
    res.status(200).json({
      message: result.alreadyWithdrawn
        ? "This entry was already withdrawn or expired."
        : "Entry withdrawn.",
      registration: result.entry
    });
  } catch (error) {
    respondWithError(res, error, "Failed to withdraw entry.");
  }
};

export const inspectOrganizerEvent = async (req, res) => {
  try {
    const result = await getOrganizerEventClaims({
      user: req.user,
      eventId: req.params.eventId
    });
    res.status(200).json(result);
  } catch (error) {
    respondWithError(res, error, "Failed to inspect event registrations.");
  }
};

export const getNotifications = async (req, res) => {
  try {
    const result = await getParticipantNotifications(req.user._id);
    res.status(200).json(result);
  } catch (error) {
    respondWithError(res, error, "Failed to load notifications.");
  }
};

export const markNotificationRead = async (req, res) => {
  try {
    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.notificationId, recipient: req.user._id },
      { $set: { readAt: new Date() } },
      { new: true }
    );
    if (!notification) {
      return res.status(404).json({ message: "Notification not found." });
    }
    res.status(200).json({ notification });
  } catch (error) {
    respondWithError(res, error, "Failed to mark notification as read.");
  }
};

export const markAllNotificationsRead = async (req, res) => {
  try {
    await Notification.updateMany(
      { recipient: req.user._id, readAt: null },
      { $set: { readAt: new Date() } }
    );
    res.status(200).json({ message: "All notifications marked as read." });
  } catch (error) {
    respondWithError(res, error, "Failed to mark notifications as read.");
  }
};
