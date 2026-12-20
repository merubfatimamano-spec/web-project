
import mongoose from "mongoose";
import Event from "../models/event.js";
import Festival from "../models/festival.js";
import Registration from "../models/Registration.js";
import User from "../models/users.js";
import Venue from "../models/Venue.js";
import RankingVersion from "../models/RankingVersion.js";
import { inTransaction } from "../services/registrationService.js";
import { getScheduledSeatDemand } from "../utils/schedulingRules.js";
import {
  getEventState,
  hasMinutePrecision,
  validateEventDates
} from "../utils/festivalRules.js";
import {
  compareEventCodesDescending,
  hasWorkshopOverlapViolation
} from "../utils/eventRules.js";
import { escapeRegex } from "../utils/search.js";

const getRegistrationStats = async (eventIds) => {
  const counts = await Registration.aggregate([
    {
      $match: {
        event: { $in: eventIds },
        status: { $in: ["confirmed", "waiting"] }
      }
    },
    {
      $group: {
        _id: { event: "$event", status: "$status" },
        count: { $sum: 1 }
      }
    }
  ]);
  const byEvent = new Map();

  for (const item of counts) {
    const eventId = String(item._id.event);
    const stats = byEvent.get(eventId) || { occupancy: 0, queueSize: 0 };
    if (item._id.status === "confirmed") stats.occupancy = item.count;
    if (item._id.status === "waiting") stats.queueSize = item.count;
    byEvent.set(eventId, stats);
  }

  return byEvent;
};

// Check workshop overlap limit
const validateWorkshopLimit = async (
  organizerId,
  openingTime,
  closingTime,
  excludeEventId = null,
  session = null
) => {
  const filter = {
    organizer: organizerId,
    format: "Workshop",
    isPublished: true
  };

  if (excludeEventId) {
    filter._id = { $ne: excludeEventId };
  }

  const workshopQuery = Event.find(filter);
  if (session) workshopQuery.session(session);
  const workshops = await workshopQuery;

  const windows = [
    { start: openingTime, end: closingTime },
    ...workshops.map((event) => ({
      start: event.openingTime,
      end: event.closingTime
    }))
  ];

  return hasWorkshopOverlapViolation(windows)
    ? "An organizer can have only two overlapping published workshops."
    : null;
};

const eventOperationError = (status, message) =>
  Object.assign(new Error(message), { status });

const getPublicEvent = (event) => {
  const result = event.toObject();
  const venue = result.schedule?.venue;
  result.isScheduled = Boolean(venue);
  result.schedulingStatus = venue ? "scheduled" : "unscheduled";
  result.schedule = venue
    ? {
        day: result.schedule.day,
        venue,
        startsAt: result.schedule.startsAt,
        endsAt: result.schedule.endsAt,
        version: result.scheduleVersion
      }
    : null;
  return result;
};

const getPublicEventState = (event, festivalClock) =>
  event.cancelledAt ? "Cancelled" : getEventState(event, festivalClock);

// Create event
export const createEvent = async (req, res) => {
  try {
    const {
      eventCode,
      title,
      description,
      format,
      capacity,
      fee,
      openingTime,
      closingTime
    } = req.body;

    if (
      !eventCode ||
      !title?.trim() ||
      !description?.trim() ||
      !format ||
      capacity === undefined ||
      fee === undefined ||
      !openingTime ||
      !closingTime
    ) {
      return res.status(400).json({
        message: "All event fields are required."
      });
    }

    const code = eventCode.trim().toUpperCase();

    if (!/^[A-Z0-9]+$/.test(code)) {
      return res.status(400).json({
        message: "Event code must contain only English letters and numbers."
      });
    }

    if (!["Workshop", "Competition"].includes(format)) {
      return res.status(400).json({
        message: "Invalid event format."
      });
    }

    if (
      !Number.isInteger(Number(capacity)) ||
      Number(capacity) < 1 ||
      Number(capacity) > 22
    ) {
      return res.status(400).json({
        message: "Capacity must be a whole number from 1 to 22."
      });
    }

    if (
      !Number.isInteger(Number(fee)) ||
      Number(fee) < 0 ||
      Number(fee) > 5000
    ) {
      return res.status(400).json({
        message: "Fee must be a whole number from PKR 0 to 5000."
      });
    }

    const festival = await Festival.findOne();

    if (!festival || !festival.isConfigured) {
      return res.status(400).json({
        message: "Festival must be configured first."
      });
    }

    const dateError = validateEventDates(
      openingTime,
      closingTime,
      festival.firstDate
    );

    if (dateError) {
      return res.status(400).json({ message: dateError });
    }

    if (
      !hasMinutePrecision(new Date(openingTime)) ||
      !hasMinutePrecision(new Date(closingTime))
    ) {
      return res.status(400).json({
        message: "Event times must use minute precision."
      });
    }

    const event = await Event.create({
      eventCode: code,
      title: title.trim(),
      description: description.trim(),
      format,
      capacity,
      fee,
      openingTime,
      closingTime,
      organizer: req.user._id,
      isPublished: false
    });

    res.status(201).json({
      message: "Event created successfully.",
      event
    });
  } catch (error) {
    const duplicateCode = error.code === 11000;
    res.status(duplicateCode ? 409 : 400).json({
      message: duplicateCode
        ? "Event code already exists."
        : error.message || "Failed to create event."
    });
  }
};

// Get events with search, filters, sorting and pagination
export const getEvents = async (req, res) => {
  try {
    const festival = await Festival.findOne();

    if (!festival || !festival.isConfigured) {
      return res.status(400).json({
        message: "Festival is not configured."
      });
    }

    const {
      search = "",
      format,
      state,
      day,
      venue,
      sortBy,
      order = "asc",
      page = 1
    } = req.query;

    const pageNumber = Number(page);

    if (!Number.isInteger(pageNumber) || pageNumber < 1) {
      return res.status(400).json({
        message: "Invalid page number."
      });
    }

    if (
      format &&
      !["Workshop", "Competition"].includes(format)
    ) {
      return res.status(400).json({
        message: "Invalid event format."
      });
    }

    if (
      state &&
      !["Open", "Closed", "Upcoming", "Cancelled"].includes(state)
    ) {
      return res.status(400).json({
        message: "Invalid event state."
      });
    }

    let dayNumber;
    if (day !== undefined) {
      dayNumber = Number(day);
      if (!Number.isInteger(dayNumber) || dayNumber < 1 || dayNumber > 3) {
        return res.status(400).json({
          message: "Festival day must be 1, 2 or 3."
        });
      }
    }

    if (venue !== undefined && !mongoose.isValidObjectId(venue)) {
      return res.status(400).json({
        message: "Invalid venue ID."
      });
    }

    if (
      sortBy &&
      !["fee", "closingTime"].includes(sortBy)
    ) {
      return res.status(400).json({
        message: "Invalid sorting option."
      });
    }

    if (!["asc", "desc"].includes(order)) {
      return res.status(400).json({
        message: "Invalid sorting order."
      });
    }

    const filter = { isPublished: true };

    if (format) filter.format = format;
    if (dayNumber !== undefined) filter["schedule.day"] = dayNumber;
    if (venue) filter["schedule.venue"] = venue;

    const events = await Event.find(filter)
      .populate("organizer", "name")
      .populate("schedule.venue", "code name seatCapacity");
    const registrationStats = await getRegistrationStats(
      events.map((event) => event._id)
    );

    let result = events.map((event) => ({
      ...getPublicEvent(event),
      state: getPublicEventState(event, festival.festivalClock),
      ...(registrationStats.get(String(event._id)) || {
        occupancy: 0,
        queueSize: 0
      })
    }));

    const searchText = search.trim().toLowerCase();

    if (searchText) {
      result = result.filter((event) =>
        event.title.toLowerCase().includes(searchText)
      );
    }

    if (state) {
      result = result.filter((event) => event.state === state);
    }

    if (!sortBy) {
      const stateOrder = {
        Open: 1,
        Closed: 2,
        Upcoming: 3,
        Cancelled: 4
      };

      result.sort((a, b) => {
        if (stateOrder[a.state] !== stateOrder[b.state]) {
          return stateOrder[a.state] - stateOrder[b.state];
        }

        const difference =
          new Date(a.closingTime) - new Date(b.closingTime);

        return difference || compareEventCodesDescending(a.eventCode, b.eventCode);
      });
    } else {
      result.sort((a, b) => {
        const difference =
          sortBy === "fee"
            ? a.fee - b.fee
            : new Date(a.closingTime) - new Date(b.closingTime);

        if (difference !== 0) {
          return order === "asc" ? difference : -difference;
        }

        return compareEventCodesDescending(a.eventCode, b.eventCode);
      });
    }

    const totalResults = result.length;
    const totalPages = Math.ceil(totalResults / 6);
    const startIndex = (pageNumber - 1) * 6;

    res.status(200).json({
      totalResults,
      currentPage: pageNumber,
      totalPages,
      events: result.slice(startIndex, startIndex + 6)
    });
  } catch (error) {
    res.status(500).json({
      message: "Failed to get events.",
      error: error.message
    });
  }
};

// Get event by code
export const getEventByCode = async (req, res) => {
  try {
    const festival = await Festival.findOne();

    if (!festival || !festival.isConfigured) {
      return res.status(400).json({
        message: "Festival is not configured."
      });
    }

    const event = await Event.findOne({
      eventCode: req.params.code.toUpperCase(),
      isPublished: true
    })
      .populate("organizer", "name")
      .populate("schedule.venue", "code name seatCapacity");

    if (!event) {
      return res.status(404).json({
        message: "Event not found."
      });
    }

    const registrationStats = await getRegistrationStats([event._id]);
    const stats = registrationStats.get(String(event._id)) || {
      occupancy: 0,
      queueSize: 0
    };

    res.status(200).json({
      event: getPublicEvent(event),
      state: getPublicEventState(event, festival.festivalClock),
      ...stats,
      vacancies: Math.max(0, event.capacity - stats.occupancy)
    });
  } catch (error) {
    res.status(500).json({
      message: "Failed to get event details.",
      error: error.message
    });
  }
};

// Get organizer's events
export const getMyEvents = async (req, res) => {
  try {
    const festival = await Festival.findOne();

    if (!festival || !festival.isConfigured) {
      return res.status(400).json({
        message: "Festival is not configured."
      });
    }

    const filter = {
      organizer: req.user._id
    };

    if (req.query.search?.trim()) {
      const search = escapeRegex(req.query.search.trim());
      filter.$or = [
        { title: { $regex: search, $options: "i" } },
        { eventCode: { $regex: search, $options: "i" } }
      ];
    }

    const events = await Event.find(filter)
      .populate("schedule.venue", "code name seatCapacity");

    const result = events.map((event) => ({
      ...event.toObject(),
      schedulingStatus: event.schedule?.venue ? "scheduled" : "unscheduled",
      state: event.cancelledAt
        ? "Cancelled"
        : event.isPublished
        ? getEventState(event, festival.festivalClock)
        : "Draft"
    }));

    res.status(200).json({
      count: result.length,
      events: result
    });
  } catch (error) {
    res.status(500).json({
      message: "Failed to get your events.",
      error: error.message
    });
  }
};

// Get all events for the administrator, including drafts
export const getAllEventsForAdmin = async (req, res) => {
  try {
    const festival = await Festival.findOne();

    const events = await Event.find()
      .populate("organizer", "name email");

    const result = events.map((event) => ({
      ...event.toObject(),
      schedulingStatus: event.schedule?.venue ? "scheduled" : "unscheduled",
      state: event.cancelledAt
        ? "Cancelled"
        : event.isPublished && festival?.isConfigured
        ? getEventState(event, festival.festivalClock)
        : "Draft"
    }));

    res.status(200).json({
      count: result.length,
      events: result
    });
  } catch (error) {
    res.status(500).json({
      message: "Failed to get all events.",
      error: error.message
    });
  }
};

// Update event
export const updateEvent = async (req, res) => {
  try {
    const event = await inTransaction(async (session) => {
      const currentEvent = await Event.findById(req.params.id).session(session);
      if (!currentEvent) throw eventOperationError(404, "Event not found.");
      if (currentEvent.cancelledAt) {
        throw eventOperationError(409, "A cancelled event cannot be edited.");
      }
      if (await RankingVersion.exists({ event: currentEvent._id }).session(session)) {
        throw eventOperationError(409, "An event cannot be edited after results are published.");
      }
      if (
        req.user.role !== "admin" &&
        currentEvent.organizer.toString() !== req.user._id.toString()
      ) {
        throw eventOperationError(403, "You can only edit your own events.");
      }

      const festival = await Festival.findOne().session(session);
      if (!festival || !festival.isConfigured) {
        throw eventOperationError(400, "Festival is not configured.");
      }

      const allowedFields =
        currentEvent.isPublished &&
        festival.festivalClock >= currentEvent.openingTime
          ? ["title", "description"]
          : [
              "title",
              "description",
              "format",
              "capacity",
              "fee",
              "openingTime",
              "closingTime"
            ];
      const disallowedFields = Object.keys(req.body).filter(
        (field) => !allowedFields.includes(field)
      );
      if (disallowedFields.length > 0) {
        throw eventOperationError(
          400,
          disallowedFields.includes("eventCode")
            ? "Event code cannot be changed."
            : `These event fields cannot be changed: ${disallowedFields.join(", ")}.`
        );
      }

      const updatedValues = {};
      allowedFields.forEach((field) => {
        if (req.body[field] !== undefined) updatedValues[field] = req.body[field];
      });

      const openingTime = updatedValues.openingTime || currentEvent.openingTime;
      const closingTime = updatedValues.closingTime || currentEvent.closingTime;
      const dateError = validateEventDates(
        openingTime,
        closingTime,
        festival.firstDate
      );
      if (dateError) throw eventOperationError(400, dateError);

      if (
        !hasMinutePrecision(new Date(openingTime)) ||
        !hasMinutePrecision(new Date(closingTime))
      ) {
        throw eventOperationError(400, "Event times must use minute precision.");
      }
      if (
        updatedValues.format &&
        !["Workshop", "Competition"].includes(updatedValues.format)
      ) {
        throw eventOperationError(400, "Invalid event format.");
      }
      if (
        updatedValues.capacity !== undefined &&
        (!Number.isInteger(Number(updatedValues.capacity)) ||
          Number(updatedValues.capacity) < 1 ||
          Number(updatedValues.capacity) > 22)
      ) {
        throw eventOperationError(400, "Capacity must be a whole number from 1 to 22.");
      }
      if (
        updatedValues.fee !== undefined &&
        (!Number.isInteger(Number(updatedValues.fee)) ||
          Number(updatedValues.fee) < 0 ||
          Number(updatedValues.fee) > 5000)
      ) {
        throw eventOperationError(400, "Fee must be a whole number from PKR 0 to 5000.");
      }

      const candidateFormat = updatedValues.format || currentEvent.format;
      if (
        currentEvent.schedule?.venue &&
        candidateFormat !== currentEvent.format
      ) {
        throw eventOperationError(
          400,
          "A scheduled event's format cannot be changed."
        );
      }
      if (currentEvent.schedule?.venue) {
        const venue = await Venue.findById(currentEvent.schedule.venue).session(session);
        const seatDemand = getScheduledSeatDemand(
          candidateFormat,
          Number(updatedValues.capacity ?? currentEvent.capacity)
        );
        if (!venue || seatDemand > venue.seatCapacity) {
          throw eventOperationError(
            400,
            "The event capacity exceeds its scheduled venue's seat capacity."
          );
        }
      }
      if (
        currentEvent.isPublished &&
        (currentEvent.format === "Workshop" || candidateFormat === "Workshop")
      ) {
        await User.updateOne(
          { _id: currentEvent.organizer },
          { $inc: { publicationRevision: 1 } },
          { session }
        );
        if (candidateFormat === "Workshop") {
          const overlapError = await validateWorkshopLimit(
            currentEvent.organizer,
            openingTime,
            closingTime,
            currentEvent._id,
            session
          );
          if (overlapError) throw eventOperationError(400, overlapError);
        }
      }

      Object.assign(currentEvent, updatedValues);
      await currentEvent.save({ session });
      return currentEvent;
    });

    res.status(200).json({
      message: "Event updated successfully.",
      event
    });
  } catch (error) {
    res.status(error.status || 400).json({
      message: error.message || "Failed to update event."
    });
  }
};

// Publish event
export const publishEvent = async (req, res) => {
  try {
    const event = await inTransaction(async (session) => {
      const currentEvent = await Event.findById(req.params.id).session(session);
      if (!currentEvent) throw eventOperationError(404, "Event not found.");
      if (currentEvent.cancelledAt) {
        throw eventOperationError(409, "A cancelled event cannot be published.");
      }
      if (
        req.user.role !== "admin" &&
        currentEvent.organizer.toString() !== req.user._id.toString()
      ) {
        throw eventOperationError(403, "You can only publish your own events.");
      }

      const festival = await Festival.findOne().session(session);
      if (!festival || !festival.isConfigured) {
        throw eventOperationError(400, "Festival is not configured.");
      }
      if (currentEvent.isPublished) {
        throw eventOperationError(400, "Event is already published.");
      }
      if (festival.festivalClock >= currentEvent.openingTime) {
        throw eventOperationError(400, "Event cannot be published after opening time.");
      }

      const dateError = validateEventDates(
        currentEvent.openingTime,
        currentEvent.closingTime,
        festival.firstDate
      );
      if (dateError) throw eventOperationError(400, dateError);
      if (
        !hasMinutePrecision(new Date(currentEvent.openingTime)) ||
        !hasMinutePrecision(new Date(currentEvent.closingTime))
      ) {
        throw eventOperationError(400, "Event times must use minute precision.");
      }

      if (currentEvent.format === "Workshop") {
        await User.updateOne(
          { _id: currentEvent.organizer },
          { $inc: { publicationRevision: 1 } },
          { session }
        );
        const overlapError = await validateWorkshopLimit(
          currentEvent.organizer,
          currentEvent.openingTime,
          currentEvent.closingTime,
          null,
          session
        );
        if (overlapError) throw eventOperationError(400, overlapError);
      }

      currentEvent.isPublished = true;
      await currentEvent.save({ session });

      if (!festival.datesLocked) {
        festival.datesLocked = true;
        await festival.save({ session });
      }
      return currentEvent;
    });

    res.status(200).json({
      message: "Event published successfully.",
      event
    });
  } catch (error) {
    res.status(error.status || 400).json({
      message: error.message || "Failed to publish event."
    });
  }
};

// Unpublish event
export const unpublishEvent = async (req, res) => {
  try {
    const event = await inTransaction(async (session) => {
      const currentEvent = await Event.findById(req.params.id).session(session);
      if (!currentEvent) throw eventOperationError(404, "Event not found.");
      if (currentEvent.cancelledAt) {
        throw eventOperationError(409, "A cancelled event cannot be unpublished.");
      }
      if (await RankingVersion.exists({ event: currentEvent._id }).session(session)) {
        throw eventOperationError(409, "An event cannot be unpublished after results are published.");
      }
      if (
        req.user.role !== "admin" &&
        currentEvent.organizer.toString() !== req.user._id.toString()
      ) {
        throw eventOperationError(403, "You can only unpublish your own events.");
      }

      const festival = await Festival.findOne().session(session);
      if (!festival || !festival.isConfigured) {
        throw eventOperationError(400, "Festival is not configured.");
      }
      if (!currentEvent.isPublished) {
        throw eventOperationError(400, "Event is already unpublished.");
      }
      if (festival.festivalClock >= currentEvent.openingTime) {
        throw eventOperationError(400, "Event cannot be unpublished after opening time.");
      }

      if (currentEvent.format === "Workshop") {
        await User.updateOne(
          { _id: currentEvent.organizer },
          { $inc: { publicationRevision: 1 } },
          { session }
        );
      }
      currentEvent.isPublished = false;
      await currentEvent.save({ session });
      return currentEvent;
    });

    res.status(200).json({
      message: "Event unpublished successfully.",
      event
    });
  } catch (error) {
    res.status(error.status || 400).json({
      message: error.message || "Failed to unpublish event."
    });
  }
};
