import axios from 'axios';
import logger from '../utils/logger.js';

const OPENWEATHER_KEY = process.env.OPENWEATHER_API_KEY;

/**
 * Fetch short-term forecast from OpenWeather 5-day/3-hour API.
 * Returns { weather, temperature, description } or null on failure.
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
      description: forecast.weather[0]?.description || 'clear sky',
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
    let source;
    if (daysAhead <= 5) {
      result = await getOpenWeatherForecast(city, targetDate);
      source = result ? 'openweather' : 'fallback';
    } else {
      result = await getOpenMeteoAverage(city, targetDate.getMonth() + 1);
      source = result ? 'openmeteo' : 'fallback';
    }

    const weather = result?.weather || 'Clear';
    const temperature = result?.temperature ?? 16.0;

    return res.json({
      city,
      date: targetDate.toISOString().split('T')[0],
      weather,
      temperature: Math.round(temperature * 10) / 10,
      source,
    });
  } catch (err) {
    const log = (req && req.log) ? req.log : logger;
    log.error('/api/weather/current error', { error: err?.message, stack: err?.stack });
    return res.status(500).json({ error: 'Internal server error' });
  }
}

/**
 * Get weather for a city over a date range.
 * Returns per-day weather with descriptions for ≤5 days,
 * monthly averages for days further out, plus overall min/max temps.
 * @param {Object} req - Express request (query: city, start_date, end_date)
 * @param {Object} res - Express response
 */
export async function weatherRangeHandler(req, res) {
  try {
    const { city, start_date, end_date } = req.query;
    if (!city || !start_date || !end_date) {
      return res.status(400).json({ error: 'Missing city, start_date, or end_date' });
    }

    const start = new Date(start_date);
    const end = new Date(end_date);
    const now = new Date();
    now.setHours(0, 0, 0, 0);

    const days = [];
    const temperatures = [];
    const sourcesUsed = new Set();

    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      const current = new Date(d);
      const dateStr = current.toISOString().split('T')[0];
      const daysAhead = Math.floor((current - now) / (1000 * 60 * 60 * 24));

      let dayData;
      if (daysAhead <= 5) {
        const result = await getOpenWeatherForecast(city, current);
        const daySource = result ? 'openweather' : 'fallback';
        sourcesUsed.add(daySource);
        dayData = {
          date: dateStr,
          weather: result?.weather || 'Clear',
          description: result?.description || 'clear sky',
          temperature: result?.temperature != null ? Math.round(result.temperature * 10) / 10 : null,
          isAverage: false,
          source: daySource,
        };
      } else {
        const result = await getOpenMeteoAverage(city, current.getMonth() + 1);
        const daySource = result ? 'openmeteo' : 'fallback';
        sourcesUsed.add(daySource);
        dayData = {
          date: dateStr,
          weather: result?.weather || 'Clear',
          description: 'monthly average',
          temperature: result?.temperature != null ? Math.round(result.temperature * 10) / 10 : null,
          isAverage: true,
          source: daySource,
        };
      }

      days.push(dayData);
      if (dayData.temperature != null) {
        temperatures.push(dayData.temperature);
      }
    }

    const minTemp = temperatures.length > 0 ? Math.min(...temperatures) : null;
    const maxTemp = temperatures.length > 0 ? Math.max(...temperatures) : null;

    let overallSource;
    if (sourcesUsed.size === 1) {
      overallSource = [...sourcesUsed][0];
    } else if (sourcesUsed.has('openweather') && sourcesUsed.has('openmeteo')) {
      overallSource = 'openweather & openmeteo';
    } else {
      overallSource = 'fallback';
    }

    return res.json({
      city,
      start_date,
      end_date,
      days,
      min_temperature: minTemp,
      max_temperature: maxTemp,
      source: overallSource,
    });
  } catch (err) {
    const log = (req && req.log) ? req.log : logger;
    log.error('/api/weather/range error', { error: err?.message, stack: err?.stack });
    return res.status(500).json({ error: 'Internal server error' });
  }
}
