import {
  mlGetCurrentWeather,
} from "../clients/mlClient.js";
import logger from '../utils/logger.js';

/**
 * Get current weather for a city from ML service.
 * @param {Object} req - Express request
 * @param {Object} res - Express response
 * @returns {Promise<void>} JSON response with weather data
 * @author - Ethan Williamson (logic and documentation)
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
    const log = (req && req.log) ? req.log : logger;
    log.error('/api/weather/current error', { error: err && err.message, stack: err && err.stack });
    return res.status(500).json({ error: "Internal server error" });
  }
}