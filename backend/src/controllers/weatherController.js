import {
  mlGetCurrentWeather,
} from "../clients/mlClient.js";

/**
 * Get current weather for a city from ML service.
 * @param {import('express').Request} req - Express request
 * @param {import('express').Response} res - Express response
 * @returns {Promise<void>} JSON response with weather data
 */
export async function weatherHandler(req, res) {
  try {
    const { city } = req.query;
    if (!city) {
      return res.status(400).json({ error: "Missing city" });
    }
    const data = await mlGetCurrentWeather({ city });
    return res.json({ source: "ml", city, results: data });
  } catch (err) {
    console.error("❌ /api/weather/current error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
}