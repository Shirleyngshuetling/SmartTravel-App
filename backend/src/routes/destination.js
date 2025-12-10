import express from "express";
import {
    destinationDetailsHandler,
    nearbyDestinationsHandler,
    destinationSearchHandler
} from "../controllers/destinationController.js";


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

export default router;

/*
| GET | /api/destination/details | Gets the details of the destination (POI) |
| GET | /api/destination/related | Gets related destinations |
| GET | /api/destination/recommendation\_score | Gets recommendation score |
| GET | /api/destination/search | Searches for nearby POIs in the database |*/