import express from "express";
import {
    destinationDetailsHandler,
    nearbyDestinationsHandler,
    recommendationScoreHandler,
    destinationSearchHandler
} from "../controllers/destinationController.js";


const router = express.Router();

// GET /api/destination/details
router.get("/details", destinationDetailsHandler);

// GET /api/destination/nearby
router.get("/nearby", nearbyDestinationsHandler);

// GET  /api/destination/recommendation_score
router.get("/recommendation_score", recommendationScoreHandler);

// GET /api/destination/search
router.get("/search", destinationSearchHandler);

export default router;

/*
| GET | /api/destination/details | Gets the details of the destination (POI) |
| GET | /api/destination/related | Gets related destinations |
| GET | /api/destination/recommendation\_score | Gets recommendation score |
| GET | /api/destination/search | Searches for nearby POIs in the database |*/