import express from "express";
import {
    getSmartRecommendationsHandler,
    getTripbagHandler,
    addToTripbagHandler,
    removeFromTripbagHandler,
    updateTripbagItemHandler
} from "../controllers/tripbagController.js";

const router = express.Router();

/**
 * GET /api/tripbag/:userId
 * Get all tripbag items for a user, optionally filtered by city_id query param
 * @query {string} [city_id] - Optional city ID to filter places by
 */
router.get("/:userId", getTripbagHandler);

/**
 * POST /api/tripbag
 * Add a place to the user's tripbag
 * @body {string} user_id - The user ID
 * @body {string} place_id - The place ID to add
 * @body {string} [notes] - Optional notes
 */
router.post("/", addToTripbagHandler);

/**
 * PUT /api/tripbag/:userId/:placeId
 * Update a tripbag item's notes or rating
 * @body {string} [notes] - Optional new notes
 * @body {number} [user_rating] - Optional rating (1-5)
 */
router.put("/:userId/:placeId", updateTripbagItemHandler);

/**
 * DELETE /api/tripbag/:userId/:placeId
 * Soft delete a place from the user's tripbag (sets removed_at for ML tracking)
 */
router.delete("/:userId/:placeId", removeFromTripbagHandler);

/**
 * POST /api/tripbag/smart_recommend
 * Get smart recommendations based on places saved in the user's tripbag
 * @author Ethan Williamson (logic and docs) and Elizabeth Hickmott (docs)
 */
router.post("/smart_recommend", getSmartRecommendationsHandler);

export default router;
