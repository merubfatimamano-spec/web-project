import express from "express";

import {
  createEvent,
  getEvents,
  getEventByCode,
  getMyEvents,
  updateEvent,
  publishEvent,
  unpublishEvent,
  getAllEventsForAdmin
} from "../controller/eventController.js";
import {
  allocateEventSchedule,
  readEventSchedule
} from "../controller/schedulingController.js";
import { cancelEventByAdmin } from "../controller/eventAdminController.js";
import {
  openAttendance,
  readAttendance,
  saveAttendance
} from "../controller/attendanceController.js";

import authMiddleware from "../middleware/authMiddleware.js";
import roleMiddleware from "../middleware/roleMiddleware.js";

const router = express.Router();

// Public event routes
router.get("/", getEvents);
router.get("/code/:code", getEventByCode);
router.get("/:eventId/schedule", readEventSchedule);
router.put(
  "/:eventId/schedule",
  authMiddleware,
  roleMiddleware("organizer"),
  allocateEventSchedule
);
router.put(
  "/:id/cancel",
  authMiddleware,
  roleMiddleware("admin"),
  cancelEventByAdmin
);
router.post(
  "/:eventId/attendance",
  authMiddleware,
  roleMiddleware("organizer", "admin"),
  openAttendance
);
router.get(
  "/:eventId/attendance",
  authMiddleware,
  roleMiddleware("organizer", "admin"),
  readAttendance
);
router.put(
  "/:eventId/attendance",
  authMiddleware,
  roleMiddleware("organizer", "admin"),
  saveAttendance
);

// Organizer routes
router.post(
  "/",
  authMiddleware,
  roleMiddleware("organizer"),
  createEvent
);

router.get(
  "/my-events",
  authMiddleware,
  roleMiddleware("organizer"),
  getMyEvents
);

router.get(
  "/admin/all",
  authMiddleware,
  roleMiddleware("admin"),
  getAllEventsForAdmin
);

router.put(
  "/:id",
  authMiddleware,
  roleMiddleware("organizer", "admin"),
  updateEvent
);

router.put(
  "/:id/publish",
  authMiddleware,
  roleMiddleware("organizer", "admin"),
  publishEvent
);

router.put(
  "/:id/unpublish",
  authMiddleware,
  roleMiddleware("organizer", "admin"),
  unpublishEvent
);

export default router;