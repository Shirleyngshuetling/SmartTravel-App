import axios from "axios";

const ML_SERVICE_URL = process.env.ML_SERVICE_URL || "http://10.249.84.179:8000";


//Creates a reusable Axios client for communicating the with ML service
const mlClient = axios.create({
  baseURL: ML_SERVICE_URL, //points to the ML service
  timeout: 60000, // prevents hanging requests as it fails after 60 secs (1 min)
});

/**
 * This function fetched the recommended destinations for a specific user.
 * @param user_id - the user's id from database
 * @param city - the city for the recommendations for
 * @param travel_date - the user's travel date
 * @param plan_id - (optional) the active travel plan ID; null for general exploration
 * @returns {Promise<any>} - the ML service's response data.
 * @author: Shirley Ng Shuet Ling (logic) and Elizabeth Hickmott (psyeh8- documentation)
 */
export async function mlGetRecommended({ user_id, city, travel_date, travel_end_date, plan_id, exclude_ids, limit }) {
    // Use POST to avoid URL-length limits when exclude_ids list is large
    const body = {
      user_id, city, travel_date, travel_end_date: travel_end_date || null, plan_id: plan_id || null, exclude_ids: exclude_ids || null, limit: limit || null,
    };
    const res = await mlClient.post("/api/feed/recommended", body);
  return res.data;
}


/**
 * This function gets the nearby attractions for a given city.
 * @param city - the city that the database is querying
 * @returns {Promise<any>} - the ML service's response data.
 * @author: Shirley Ng Shuet Ling (logic) and Elizabeth Hickmott (psyeh8- documentation)
 */
export async function mlGetNearby({ city }) {
    // GET /api/feed/nearby?city=...
    const res = await mlClient.get("/api/feed/nearby", { params: { city } });
  return res.data;
}

/**
 * This function gets the details for a specific destination.
 * @param place_id - the destination's unique place id.
 * @returns {Promise<any>} - the ML service's response data.
 * @author: Shirley Ng Shuet Ling (logic), Ethan Williamson (logic) and Elizabeth Hickmott (psyeh8- documentation)
 */
export async function mlGetDestinationDetails({ place_id }) {
    // GET /api/destination/details?place_id=...
    const res = await mlClient.get("/api/destination/details", { //
    params: { place_id },
  });
  return res.data;
}

/**
 * This functions gets the ML-generated recommendation score for each user based on their preferences for a city.
 * @param user_id - the user's unique id
 * @param place_id - the destination's unique id
 * @returns {Promise<any>} - the ML service's response data.
 * @author: Shirley Ng Shuet Ling (logic) and Elizabeth Hickmott (psyeh8- documentation)
 */
export async function mlGetRecommendationScore({ user_id, place_id }) {
    // GET /api/destination/recommendation_score?user_id=...&place_id=...
    const res = await mlClient.get("/api/destination/recommendation_score", { //
    params: { user_id, place_id },
  });
  return res.data;
}

/**
 * This functions searches destinations within a city using a keyword.
 * @param city - the city that we are searching within.
 * @param keyword - the search query
 * @returns {Promise<any>} - the ML service's response data.
 * @author: Shirley Ng Shuet Ling (logic) and Elizabeth Hickmott (psyeh8- documentation)
 */
export async function mlSearchDestination({ city, keyword }) {
    // GET /api/destination/search?city=...&keyword=...
  const res = await mlClient.get("/api/destination/search", {
    params: { city, keyword },
  });
  return res.data;
}

/**
 * This function submits the user onboarding preferences for personalisation.
 * @param user_id - the user's unique id
 * @param preferences - the user's preferences
 * @returns {Promise<any>} - the ML service's response data.
 * @author: Shirley Ng Shuet Ling (logic) and Elizabeth Hickmott (psyeh8- documentation)
 */
export async function mlUserOnboarding({ user_id, preferences }) {
    // POST /api/user/onboarding
  const res = await mlClient.post("/api/user/onboarding", {
    user_id,
    preferences,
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

/**
 * Get weather-based recommendations for days with significant weather events.
 * @param {string} user_id - User's unique id
 * @param {string} city - Destination city
 * @param {string} start_date - Trip start date (YYYY-MM-DD)
 * @param {string} end_date - Trip end date (YYYY-MM-DD)
 * @param {string} [plan_id] - Optional travel plan ID
 * @returns {Promise<Object>} Weather alert recommendations
 */
export async function mlGetWeatherAlerts({ user_id, city, start_date, end_date, plan_id }) {
  const payload = { user_id, city, start_date, end_date, plan_id: plan_id || null };
  try {
    const res = await mlClient.post("/api/feed/weather_alerts", payload);
    return res.data;
  } catch (err) {
    logger.error('[mlClient] weather_alerts error status:', err?.response?.status);
    logger.error('[mlClient] weather_alerts error data:', JSON.stringify(err?.response?.data));
    logger.error('[mlClient] weather_alerts error message:', err?.message);
    throw err;
  }
}

/**
 * Get co-occurrence recommendations — places other users commonly save alongside
 * the given saved places ("users who have this also have these").
 * @param {string} params.user_id - The user ID
 * @param {string[]} params.saved_places - Array of OSM IDs currently in the tripbag
 * @param {string} [params.travel_date] - Optional travel date (YYYY-MM-DD)
 * @param {string} [params.plan_id] - Optional travel plan ID for per-plan learned preferences
 * @returns {Promise<Object>} Co-occurrence recommendations from the ML service
 */
export async function mlGetAlsoAdded({ user_id, saved_places, travel_date, plan_id }) {
  const res = await mlClient.post("/api/tripbag/also_added", {
    user_id,
    saved_places,
    travel_date: travel_date || null,
    plan_id: plan_id || null,
  });
  return res.data;
}

/**
 * Trigger feature aggregation for a specific user in the ML service.
 * Called after hard-intent events (tripbag_add, navigate_click, itinerary_add,
 * feedback_submitted) to keep the feature_store up to date.
 * Fire-and-forget — callers should NOT await this.
 * @param {string} user_id - The user whose features should be re-aggregated
 * @returns {Promise<any>} - the ML service's response data.
 * @author: Shirley Ng Shuet Ling (logic)
 */
export async function mlTriggerAggregation({ user_id }) {
  // POST /api/features/aggregate
  const res = await mlClient.post("/api/features/aggregate", { user_id });
  return res.data;
}
