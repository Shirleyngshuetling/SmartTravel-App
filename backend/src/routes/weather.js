import express from "express";
import {
  weatherHandler,
} from "../controllers/weatherController.js";

const router = express.Router();

/**
 * Weather routes for retrieving current weather information.
 * @author Ethan Williamson
 */

// GET /api/weather/current - Returns current weather data for a specified city
router.get("/current", weatherHandler);

export default router;