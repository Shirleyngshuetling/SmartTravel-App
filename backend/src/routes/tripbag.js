import express from "express";
import { authenticateToken } from "../middleware/authMiddleware.js";
import {
    getSmartRecommendationsHandler,
    getTripbagHandler,
    addToTripbagHandler,
    removeFromTripbagHandler,
    updateTripbagItemHandler
} from "../controllers/tripbagController.js";

import { submitTripFeedbackHandler } from "../controllers/tripFeedbackController.js";

const router = express.Router();

/**
 * GET /api/tripbag
 * Get all tripbag items for the authenticated user, optionally filtered by city
 * User ID is extracted from JWT token
 * @query {string} [city_id] - Optional city ID to filter places by
 * @query {string} [city_name] - Optional city name to filter places by (will be resolved to city_id)
 */
router.get("/", authenticateToken, getTripbagHandler);

/**
 * GET /api/tripbag/:userId
 * Get all tripbag items for a user, optionally filtered by city
 * @deprecated Use GET /api/tripbag instead (userId is extracted from JWT)
 * @query {string} [city_id] - Optional city ID to filter places by
 * @query {string} [city_name] - Optional city name to filter places by (will be resolved to city_id)
 */
router.get("/:userId", authenticateToken, getTripbagHandler);

/**
 * POST /api/tripbag
 * Add a place to the user's tripbag
 * @body {string} user_id - The user ID
 * @body {string} place_id - The place ID to add
 * @body {string} [notes] - Optional notes
 */
router.post("/", authenticateToken, addToTripbagHandler);

/**
 * PUT /api/tripbag/:userId/:placeId
 * Update a tripbag item's notes or rating
 * @body {string} [notes] - Optional new notes
 * @body {number} [user_rating] - Optional rating (1-5)
 */
router.put("/:userId/:placeId", authenticateToken, updateTripbagItemHandler);

/**
 * DELETE /api/tripbag/:placeId
 * Soft delete a place from the user's tripbag (sets removed_at for ML tracking)
 * User ID is extracted from JWT token
 */
router.delete("/:placeId", authenticateToken, removeFromTripbagHandler);

/**
 * POST /api/tripbag/smart_recommend
 * Get smart recommendations based on places saved in the user's tripbag
 * @author Ethan Williamson (logic and docs) and Elizabeth Hickmott (docs)
 */
router.post("/smart_recommend", authenticateToken, getSmartRecommendationsHandler);


/**
 * POST /api/trips/:tripId/feedback
 * Submit rating for a completed trip
 * @author Elizabeth Hickmott (psyeh8)
 */
router.post("/:tripId/feedback", authenticateToken, submitTripFeedbackHandler);


export default router;
