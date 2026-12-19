import express from "express";
import {
  addVenue,
  editVenue,
  listVenues,
  removeVenue
} from "../controller/schedulingController.js";
import authMiddleware from "../middleware/authMiddleware.js";
import roleMiddleware from "../middleware/roleMiddleware.js";

const router = express.Router();

router.get("/", listVenues);
router.post("/", authMiddleware, roleMiddleware("admin"), addVenue);
router.put("/:venueId", authMiddleware, roleMiddleware("admin"), editVenue);
router.delete("/:venueId", authMiddleware, roleMiddleware("admin"), removeVenue);

export default router;
