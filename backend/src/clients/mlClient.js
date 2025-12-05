import axios from "axios";

const ML_SERVICE_URL = process.env.ML_SERVICE_URL || "http://10.249.84.179:8000";

const mlClient = axios.create({
  baseURL: ML_SERVICE_URL,
  timeout: 60000,
});

/**
 * Get recommended destinations for a user.
 * @param {Object} params - The parameters object
 * @param {string} params.user_id - The id of the user whose feed we want to get
 * @param {string} params.city - The city we are recommending for
 * @param {string} params.travel_date - The day we are recommending for in YYYY-MM-DD format
 * @returns {Promise<Object>} The result from the ML service
 */
export async function mlGetRecommended({ user_id, city, travel_date }) {
  const res = await mlClient.get("/api/feed/recommended", {
    params: { user_id, city, travel_date },
  });
  return res.data;
}

/**
 * Get trending destinations for a city.
 * @param {Object} params - The parameters object
 * @param {string} params.city - The city we are getting trending recommendations for
 * @returns {Promise<Object>} The result from the ML service
 */
export async function mlGetTrending({ city }) {
  const res = await mlClient.get("/api/feed/trending", { params: { city } });
  return res.data;
}

/**
 * Get nearby destinations for a city.
 * @param {Object} params - The parameters object
 * @param {string} params.city - The city we are getting nearby recommendations for
 * @returns {Promise<Object>} The result from the ML service
 */
export async function mlGetNearby({ city }) {
  const res = await mlClient.get("/api/feed/nearby", { params: { city } });
  return res.data;
}

/**
 * Get destination details for a place.
 * @param {Object} params - The parameters object
 * @param {string} params.place_id - The place id whose details we want
 * @returns {Promise<Object>} The result from the ML service
 */
export async function mlGetDestinationDetails({ place_id }) {
  const res = await mlClient.get("/api/destination/details", { //
    params: { place_id },
  });
  return res.data;
}

/**
 * Get recommendation score for a user and place.
 * @param {Object} params - The parameters object
 * @param {string} params.user_id - The id of the user for recommendation score
 * @param {string} params.place_id - The place id for which to compute score
 * @returns {Promise<Object>} The result from the ML service
 */
export async function mlGetRecommendationScore({ user_id, place_id }) {
  const res = await mlClient.get("/api/destination/recommendation_score", { //
    params: { user_id, place_id },
  });
  return res.data;
}

/**
 * Search for destinations in a city.
 * @param {Object} params - The parameters object
 * @param {string} params.city - The city to search destinations in
 * @param {string} params.keyword - The search keyword for destination names/descriptions
 * @returns {Promise<Object>} The result from the ML service
 */
export async function mlSearchDestination({ city, keyword }) {
  const res = await mlClient.get("/api/destination/search", {
    params: { city, keyword },
  });
  return res.data;
}

/**
 * Submit user onboarding preferences.
 * @param {Object} params - The parameters object
 * @param {string} params.user_id - The id of the user completing onboarding
 * @param {Object} params.preferences - The user's preferences submitted during onboarding
 * @returns {Promise<Object>} The result from the ML service
 */
export async function mlUserOnboarding({ user_id, preferences }) {
  const res = await mlClient.post("/api/user/onboarding", {
    user_id,
    preferences,
  });
  return res.data;
}

/**
 * Get current weather for a city.
 * @param {Object} params - The parameters object
 * @param {string} params.city - The city to get current weather for
 * @returns {Promise<Object>} The result from the ML service
 */
export async function mlGetCurrentWeather({ city }) {
  const res = await mlClient.get("/api/weather/current", {
    params: { city },
  });
  return res.data;
}

/**
 * Get smart recommendations based on saved places in tripbag.
 * @param {Object} params - The parameters object
 * @param {string} params.user_id - The id of the user requesting recommendations
 * @param {string[]} params.saved_places - Array of place IDs (OSM IDs) currently in the tripbag
 * @param {string} [params.travel_date] - Optional travel date in YYYY-MM-DD format
 * @returns {Promise<Object>} The result from the ML service with smart recommendations
 */
export async function mlGetSmartRecommendations({ user_id, saved_places, travel_date }) {
  const res = await mlClient.post("/api/tripbag/smart_recommend", {
    user_id,
    saved_places,
    travel_date,
  });
  return res.data;
}
