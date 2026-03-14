import express from "express";
import {
    destinationDetailsHandler,
    nearbyDestinationsHandler,
    destinationSearchHandler,
    recommendationScoreHandler
} from "../controllers/destinationController.js";
import { authenticateToken } from "../middleware/authMiddleware.js";


/**
 * This file stores the destination endpoints that interact with ML service and database. This retrieves the POI info for nearby recommendations and search results.
 * @author Ethan Williamson (logic) and Elizabeth Hickmott (docs)
 */
const router = express.Router();

// GET /api/destination/details
router.get("/details", destinationDetailsHandler);

// GET /api/destination/nearby
router.get("/nearby", nearbyDestinationsHandler);

// GET /api/destination/search
router.get("/search", destinationSearchHandler);

// GET /api/destination/recommendation_score?place_id=...
router.get("/recommendation_score", authenticateToken, recommendationScoreHandler);

export default router;

/*
| GET | /api/destination/details | Gets the details of the destination (POI) |
| GET | /api/destination/related | Gets related destinations |
| GET | /api/destination/recommendation\_score | Gets recommendation score |
| GET | /api/destination/search | Searches for nearby POIs in the database |*/