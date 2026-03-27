import express from "express";
import {
  destinationDetailsHandler,
  nearbyDestinationsHandler,
  similarDestinationsHandler,
  alsoSavedDestinationsHandler,
  destinationSearchHandler,
  recommendationScoreHandler,
} from "../controllers/destinationController.js";
import { authenticateToken } from "../middleware/authMiddleware.js";

/**
 * Destination routes for retrieving POI details and recommendations.
 * Interacts with ML service and database for nearby recommendations and search.
 * @author Ethan Williamson and Shirley Ng 
 */
const router = express.Router();

// GET /api/destination/details - Retrieves destination details by ID
router.get("/details", destinationDetailsHandler);

// GET /api/destination/nearby - Retrieves destinations nearby a given location
router.get("/nearby", nearbyDestinationsHandler);

// GET /api/destination/similar - Retrieves destinations similar by tags/category
router.get("/similar", similarDestinationsHandler);

// GET /api/destination/also_saved - Places other users commonly saved alongside this POI
router.get("/also_saved", alsoSavedDestinationsHandler);

// GET /api/destination/search - Searches for destinations by query
router.get("/search", destinationSearchHandler);

// GET /api/destination/recommendation_score - Gets ML recommendation score for user/place pair
router.get("/recommendation_score", authenticateToken, recommendationScoreHandler);

export default router;