import { cancelEvent, EventAdminError } from "../services/eventAdminService.js";

export const cancelEventByAdmin = async (req, res) => {
  try {
    const result = await cancelEvent({
      eventId: req.params.id,
      user: req.user,
      reason: req.body.reason
    });
    res.status(200).json({
      message: result.replayed ? "Event was already cancelled." : "Event cancelled.",
      event: result.event
    });
  } catch (error) {
    const status = error instanceof EventAdminError
      ? error.status
      : error.code === 11000
        ? 409
        : 500;
    res.status(status).json({
      message: error.code === 11000
        ? "This operation conflicts with existing data."
        : error.message || "Failed to cancel event."
    });
  }
};
