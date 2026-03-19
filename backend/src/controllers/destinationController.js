// import from destination service
import {
    getDestinationDetails,
    getNearbyDestinations,
    searchDestinations
} from "../services/destinationService.js";
import { mlGetRecommendationScore } from "../clients/mlClient.js";

/**
 * Get details for a destination by id.
 * @param {Object} req - Express request (expects query.id)
 * @param {Object} res - Express response
 * @returns {Promise<void>} JSON response with destination details
 * @author Ethan Williamson (logic and documentation)
 */
export const destinationDetailsHandler = async (req, res) => {
    const { id } = req.query;
    if (!id) return res.status(400).json({ message: "Destination ID is required" });

    try {
        const destinationDetails = await getDestinationDetails(id);
        res.json(destinationDetails);
    } catch (error) {
        const status = error.message === "Destination not found" ? 404 : 500;
        res.status(status).json({ message: error.message });
    }
}

/**
 * Get destinations nearby a given destination id.
 * @param {Object} req - Express request (expects query.id)
 * @param {Object} res - Express response
 * @returns {Promise<void>} JSON response with nearby destinations
 * @author Ethan Williamson (logic and documentation)
 */
export const nearbyDestinationsHandler = async (req, res) => {
    const { id } = req.query;
    if (!id) return res.status(400).json({ message: "Destination ID is required" });

    try {
        const nearbyDestinations = await getNearbyDestinations(id);
        res.json(nearbyDestinations);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
}

/**
 * Search destinations by query string.
 * @param {Object} req - Express request (expects query.query)
 * @param {Object} res - Express response
 * @returns {Promise<void>} JSON response with search results
 * @author Ethan Williamson (logic and documentation)
 */
export const destinationSearchHandler = async (req, res) => {
    const { query } = req.query;
    if (!query) return res.status(400).json({ message: "Search query is required" });

    try {
        const searchResults = await searchDestinations(query);
        res.json(searchResults);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
}

/**
 * Get DeepFM recommendation score for a user/place pair.
 * @param {Object} req - Express request (expects query.place_id, user from JWT)
 * @param {Object} res - Express response
 * @returns {Promise<void>} JSON response with prediction score
 */
export const recommendationScoreHandler = async (req, res) => {
    const { place_id } = req.query;
    const user_id = req.user?.user_id;
    if (!place_id) return res.status(400).json({ message: "place_id is required" });
    if (!user_id) return res.status(401).json({ message: "Authentication required" });

    try {
        const result = await mlGetRecommendationScore({ user_id, place_id });
        res.json(result);
    } catch (error) {
        console.error('Recommendation score error:', error.message);
        res.status(error.response?.status || 500).json({
            message: "Failed to get recommendation score",
            details: error.response?.data || error.message,
        });
    }
}