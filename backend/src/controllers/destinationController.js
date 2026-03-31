import {
  getDestinationDetails,
  getNearbyDestinations,
  getSimilarDestinations,
  getAlsoSavedDestinations,
  searchDestinations,
} from "../services/destinationService.js";
import { mlGetRecommendationScore } from "../clients/mlClient.js";
import logger from "../utils/logger.js";

/**
 * Retrieves destination details by ID.
 * @param {Object} req - Express request (expects query.id)
 * @param {Object} res - Express response
 * @returns {Promise<void>} JSON response with destination details
 * @author Ethan Williamson
 */
export const destinationDetailsHandler = async (req, res) => {
  const { id } = req.query;

  if (!id) {
    return res.status(400).json({ message: "Destination ID is required" });
  }

  const destinationDetails = await getDestinationDetails(id);
  res.json(destinationDetails);
};

/**
 * Retrieves nearby destinations.
 * @param {Object} req - Express request (expects query.id)
 * @param {Object} res - Express response
 * @returns {Promise<void>} JSON response with nearby destinations
 * @author Ethan Williamson
 */
export const nearbyDestinationsHandler = async (req, res) => {
  const { id } = req.query;

  if (!id) {
    return res.status(400).json({ message: "Destination ID is required" });
  }

  const nearbyDestinations = await getNearbyDestinations(id);
  res.json(nearbyDestinations);
};

/**
 * Retrieves similar destinations based on shared tags and category.
 * @param {Object} req - Express request (expects query.id)
 * @param {Object} res - Express response
 * @returns {Promise<void>} JSON response with similar destinations
 * @author Shirley Ng
 */
export const similarDestinationsHandler = async (req, res) => {
  const { id } = req.query;

  if (!id) {
    return res.status(400).json({ message: "Destination ID is required" });
  }

  try {
    const similarDestinations = await getSimilarDestinations(id);
    res.json(similarDestinations);
  } catch (error) {
    logger.error('Similar destinations error', { error: error.message });
    res.status(500).json({ message: "Failed to get similar destinations" });
  }
};

/**
 * Retrieves places that other users commonly saved alongside this destination,
 * based on cross-user tripbag co-occurrence data. Returns an empty array if
 * no co-occurrence data is available for this POI.
 * @param {Object} req - Express request (expects query.id)
 * @param {Object} res - Express response
 * @returns {Promise<void>} JSON response with co-occurring places or empty array
 */
export const alsoSavedDestinationsHandler = async (req, res) => {
  const { id } = req.query;

  if (!id) {
    return res.status(400).json({ message: "Destination ID is required" });
  }

  try {
    const places = await getAlsoSavedDestinations(id);
    res.json({ also_saved: places });
  } catch (error) {
    logger.error('Also-saved destinations error', { error: error.message });
    res.status(500).json({ message: "Failed to get also-saved destinations" });
  }
};

/**
 * Searches destinations by query string.
 * @param {Object} req - Express request (expects query.query and query.city)
 * @param {Object} res - Express response
 * @returns {Promise<void>} JSON response with search results
 * @author Ethan Williamson
 */
export const destinationSearchHandler = async (req, res) => {
  const query = String(req.query.query || '').trim();
  const city = String(req.query.city || '').trim();

  if (!query) {
    return res.status(400).json({ message: "Search query is required" });
  }

  if (!city) {
    return res.status(400).json({ message: "City is required" });
  }

  const searchResults = await searchDestinations(query, city);
  res.json(searchResults);
};

/**
 * Retrieves DeepFM recommendation score for a user/place pair.
 * @param {Object} req - Express request (expects query.place_id, user from JWT)
 * @param {Object} res - Express response
 * @returns {Promise<void>} JSON response with prediction score or error
 * @author Ethan Williamson
 */
export const recommendationScoreHandler = async (req, res) => {
  const { place_id } = req.query;
  const user_id = req.user?.user_id;

  if (!place_id) {
    return res.status(400).json({ message: "place_id is required" });
  }

  if (!user_id) {
    return res.status(401).json({ message: "Authentication required" });
  }

  try {
    const result = await mlGetRecommendationScore({ user_id, place_id });
    res.json(result);
  } catch (error) {
    logger.error('Recommendation score error', { error: error.message });
    res.status(error.response?.status || 500).json({
      message: "Failed to get recommendation score",
      details: error.response?.data || error.message,
    });
  }
};