import express from "express";
import {
  weatherHandler,
  weatherRangeHandler,
} from "../controllers/weatherController.js";

const router = express.Router();

/**
 * Weather routes for retrieving current weather information.
 * @author Ethan Williamson
 */

// GET /api/weather/current - Returns current weather data for a specified city
router.get("/current", weatherHandler);

// GET /api/weather/range - Returns weather for a date range with per-day details
router.get("/range", weatherRangeHandler);

export default router;