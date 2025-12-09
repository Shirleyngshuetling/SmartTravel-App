import express from "express";
import {
  weatherHandler
} from "../controllers/weatherController.js";
const router = express.Router();

/**
 * This file includes the weather routes as it handles the weather endpoints.
 * @author Ethan Williamson (logic) and Elizabeth Hickmott (psyeh8- docs)
 */

// GET /api/weather/current
router.get("/current", weatherHandler); //Returns current weather data for a specified city.

export default router;

/**
 * ----------------------------------------------------------------
 * | GET | /api/weather/current | Get current weather data for a city |
 */