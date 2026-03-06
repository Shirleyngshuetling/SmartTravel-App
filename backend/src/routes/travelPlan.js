import express from "express";
import { authenticateToken } from "../middleware/authMiddleware.js";
import {
    getTravelPlanHandler,
    getUserPlansHandler,
    createTravelPlanHandler,
    deleteTravelPlanHandler,
    updateTravelPlanHandler,
    createScheduleLinkHandler,
    deleteScheduleLinkHandler,
    updateScheduleEntryHandler,
    deleteScheduleEntryHandler
} from "../controllers/travelPlanController.js";

/**
 * This file includes the travel plan routes.
 * @author Ethan Williamson (logic) and Elizabeth Hickmott (docs)
 */
const router = express.Router();

// Travel Plan routes
// GET /api/travelplan/user/:userId - Retrieves all travel plans for a user
router.get("/user/:userId", authenticateToken, getUserPlansHandler);

// GET /api/travelplan?user_id=xxx - Alternative: get plans by query param
router.get("/", authenticateToken, getUserPlansHandler);

// GET /api/travelplan/:planId - Retrieves a travel plan by ID (not implemented yet)
router.get("/:planId", authenticateToken, getTravelPlanHandler);

// POST /api/travelplan - Creates a new travel plan with details provided in the request body
router.post("/", authenticateToken, createTravelPlanHandler);

// DELETE /api/travelplan/:planId - Deletes an existing travel plan by its ID
router.delete("/:planId", authenticateToken, deleteTravelPlanHandler);

// PATCH /api/travelplan/:planId - Updates an existing travel plan with new data
router.patch("/:planId", authenticateToken, updateTravelPlanHandler);

// Schedule Entry routes
// PATCH /api/travelplan/schedule/:scheduleId - Updates a schedule entry
router.patch("/schedule/:scheduleId", authenticateToken, updateScheduleEntryHandler);

// DELETE /api/travelplan/schedule/:scheduleId - Deletes a schedule entry
router.delete("/schedule/:scheduleId", authenticateToken, deleteScheduleEntryHandler);

// Schedule Link routes
// POST /api/travelplan/link - Creates a link between two schedule entries
router.post("/link", authenticateToken, createScheduleLinkHandler);

// DELETE /api/travelplan/link/:linkId - Deletes a schedule link
router.delete("/link/:linkId", authenticateToken, deleteScheduleLinkHandler);

export default router;