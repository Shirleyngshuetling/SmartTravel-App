import axios from 'axios';
import logger from '../utils/logger.js';

const GOOGLE_API_KEY = process.env.GOOGLE_PLACES_API_KEY;
const GOOGLE_PLACES_BASE_URL = process.env.GOOGLE_PLACES_BASE_URL || 'https://places.googleapis.com';

/**
 * Get photos, opening hours, formatted address, price range and rating for a place from Google Places API.
 * @param {string} googlePlaceId - Google place identifier
 * @returns {Promise<Object|null>} The place details or null on error
 * @author Ethan Williamson (logic)
 */
export async function getPlaceDetails(googlePlaceId) {
  // Only fetch if enable google api is true and we have a place id and api key, otherwise return null and throw a warning
  if (process.env.ENABLE_GOOGLE_API !== 'true') return null;
  if (!googlePlaceId || !GOOGLE_API_KEY) return null;
  try {
    // New Places API (v1)
    const url = `${GOOGLE_PLACES_BASE_URL}/v1/places/${googlePlaceId}`;
    const response = await axios.get(url, {
      headers: {
        'X-Goog-Api-Key': GOOGLE_API_KEY,
        'X-Goog-FieldMask': 'photos,currentOpeningHours,priceRange,rating,formattedAddress'
      }
    });

    return response.data;
  } catch (error) {
    logger.warn(`Error fetching Google place details for ${googlePlaceId}`, { error: error && error.message });
    return null;
  }
}

/**
 * Build a Google Places photo URL.
 * @param {string} photoName - Photo resource name from Places API
 * @param {number} [maxWidth=400] - Maximum width in pixels
 * @returns {string|null} Photo URL or null when unavailable
 */
export function getPhotoUrl(photoName, maxWidth = 400) {
  if (!photoName || !GOOGLE_API_KEY) return null;
  return `${GOOGLE_PLACES_BASE_URL}/v1/${photoName}/media?key=${GOOGLE_API_KEY}&maxWidthPx=${maxWidth}`;
}
