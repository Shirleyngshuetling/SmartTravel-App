import axios from 'axios';
import logger from '../utils/logger.js';

const OPENWEATHER_KEY = process.env.OPENWEATHER_API_KEY;

/**
 * Fetch short-term forecast from OpenWeather 5-day/3-hour API.
 * Returns { weather, temperature } or null on failure.
 */
async function getOpenWeatherForecast(city, targetDate) {
  try {
    const { data } = await axios.get(
      'https://api.openweathermap.org/data/2.5/forecast',
      { params: { q: city, appid: OPENWEATHER_KEY, units: 'metric' }, timeout: 15000 }
    );

    if (!data.list || data.list.length === 0) return null;

    const targetStr = targetDate.toISOString().split('T')[0];
    let forecast = data.list.find(e => (e.dt_txt || '').includes(targetStr));
    if (!forecast) forecast = data.list[0]; // fallback to earliest

    return {
      weather: forecast.weather[0]?.main || 'Clear',
      temperature: forecast.main?.temp ?? null,
    };
  } catch (err) {
    logger.warn(`OpenWeather request failed for ${city}: ${err.message}`);
    return null;
  }
}

/**
 * Fetch monthly climate averages from Open-Meteo ERA5 archive.
 * Used when the target date is more than 5 days out.
 */
async function getOpenMeteoAverage(city, month) {
  try {
    // Geocode city
    const { data: geoData } = await axios.get(
      `https://geocoding-api.open-meteo.com/v1/search`,
      { params: { name: city }, timeout: 10000 }
    );

    if (!geoData.results || geoData.results.length === 0) return null;

    const { latitude, longitude } = geoData.results[0];

    // ERA5 archive with fixed reference year
    const year = 2020;
    const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
    const lastDay = new Date(year, month, 0).getDate();
    const endDate = `${year}-${String(month).padStart(2, '0')}-${lastDay}`;

    const { data } = await axios.get(
      'https://archive-api.open-meteo.com/v1/era5',
      {
        params: {
          latitude, longitude,
          start_date: startDate,
          end_date: endDate,
          daily: 'temperature_2m_mean',
          timezone: 'UTC',
        },
        timeout: 10000,
      }
    );

    const temps = data?.daily?.temperature_2m_mean;
    if (!temps || temps.length === 0) return null;

    const avgTemp = temps.reduce((a, b) => a + b, 0) / temps.length;
    return {
      weather: avgTemp > 20 ? 'Clear' : 'Clouds',
      temperature: avgTemp,
    };
  } catch (err) {
    logger.warn(`Open-Meteo request failed for ${city}: ${err.message}`);
    return null;
  }
}

/**
 * Get weather for a city on a given date.
 * Uses OpenWeather for ≤5 days ahead, Open-Meteo averages for further out.
 * @param {Object} req - Express request (query: city, date?)
 * @param {Object} res - Express response
 */
export async function weatherHandler(req, res) {
  try {
    const { city, date } = req.query;
    if (!city) {
      return res.status(400).json({ error: 'Missing city' });
    }

    const targetDate = date ? new Date(date) : new Date();
    const now = new Date();
    const daysAhead = Math.floor((targetDate - now) / (1000 * 60 * 60 * 24));

    let result;
    if (daysAhead <= 5) {
      result = await getOpenWeatherForecast(city, targetDate);
    } else {
      result = await getOpenMeteoAverage(city, targetDate.getMonth() + 1);
    }

    const weather = result?.weather || 'Clear';
    const temperature = result?.temperature ?? 16.0;

    return res.json({
      city,
      date: targetDate.toISOString().split('T')[0],
      weather,
      temperature: Math.round(temperature * 10) / 10,
    });
  } catch (err) {
    const log = (req && req.log) ? req.log : logger;
    log.error('/api/weather/current error', { error: err?.message, stack: err?.stack });
    return res.status(500).json({ error: 'Internal server error' });
  }
}
