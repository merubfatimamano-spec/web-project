import {
  createVenue,
  deleteVenue,
  getEventSchedule,
  getVenues,
  SchedulingError,
  setEventSchedule,
  updateVenue
} from "../services/schedulingService.js";

const respondWithError = (res, error, fallbackMessage) => {
  if (error instanceof SchedulingError) {
    return res.status(error.status).json({
      message: error.message,
      ...(error.conflicts.length ? { conflicts: error.conflicts } : {})
    });
  }
  if (error.code === 11000) {
    return res.status(409).json({ message: "Venue code and name must be unique." });
  }
  return res.status(500).json({
    message: fallbackMessage,
    error: error.message
  });
};

export const listVenues = async (req, res) => {
  try {
    res.status(200).json({ venues: await getVenues() });
  } catch (error) {
    respondWithError(res, error, "Failed to get venues.");
  }
};

export const addVenue = async (req, res) => {
  try {
    const venue = await createVenue(req.body);
    res.status(201).json({ message: "Venue created.", venue });
  } catch (error) {
    respondWithError(res, error, "Failed to create venue.");
  }
};

export const editVenue = async (req, res) => {
  try {
    const venue = await updateVenue(req.params.venueId, req.body);
    res.status(200).json({ message: "Venue updated.", venue });
  } catch (error) {
    respondWithError(res, error, "Failed to update venue.");
  }
};

export const removeVenue = async (req, res) => {
  try {
    await deleteVenue(req.params.venueId);
    res.status(200).json({ message: "Venue deleted." });
  } catch (error) {
    respondWithError(res, error, "Failed to delete venue.");
  }
};

export const readEventSchedule = async (req, res) => {
  try {
    const result = await getEventSchedule({
      eventId: req.params.eventId,
      user: req.user || null
    });
    res.status(200).json(result);
  } catch (error) {
    respondWithError(res, error, "Failed to get event schedule.");
  }
};

export const allocateEventSchedule = async (req, res) => {
  try {
    const result = await setEventSchedule({
      eventId: req.params.eventId,
      user: req.user,
      ...req.body
    });
    res.status(200).json({
      message: "Event schedule saved.",
      ...result
    });
  } catch (error) {
    respondWithError(res, error, "Failed to save event schedule.");
  }
};
