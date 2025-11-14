import express from "express";


const router = express.Router();

// GET /api/destination/details
router.get("/details", getDestinationDetails);

// GET /api/destination/related
router.get("/related", getRelatedDestinations);

// GET  /api/destination/recommendation_score
router.get("/recommendation_score", getRecommendationScore);

// GET /api/destination/search
router.get("/search", searchDestinations);

export default router;

/*
| GET | /api/destination/details | Gets the details of the destination (POI) |
| GET | /api/destination/related | Gets related destinations |
| GET | /api/destination/recommendation\_score | Gets recommendation score |
| GET | /api/destination/search | Searches for nearby POIs in the database |*/