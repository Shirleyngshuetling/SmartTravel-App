import { mlGetSmartRecommendations } from "../clients/mlClient.js";

/**
 * Get smart recommendations based on places in the user's tripbag.
 * This endpoint proxies the request to the ML service which provides
 * intelligent recommendations based on semantic tag similarity, proximity,
 * weather conditions, events, and DeepFM scoring.
 * 
 * @param {express.Request} req - Express request object
 * @param {string} req.body.user_id - The user ID requesting recommendations
 * @param {string[]} req.body.saved_places - Array of OSM IDs of places in the tripbag
 * @param {string} [req.body.travel_date] - Optional travel date in YYYY-MM-DD format
 * @param {express.Response} res - Express response object
 * @returns {Promise<void>} Sends the smart recommendations or an error response
 * 
 * @throws {400} If user_id or saved_places are missing
 * @throws {500} If the ML service request fails
 * 
 * @example
 * // Request:
 * // POST /api/tripbag/smartrecommend
 * // Content-Type: application/json
 * // {
 * //   "user_id": "u0001",
 * //   "saved_places": ["259711313", "149118746"],
 * //   "travel_date": "2025-12-15"
 * // }
 * 
 * @description
 * The ML service analyzes the user's saved places and returns recommendations that:
 * - Have similar semantic tags (tourism, cuisine, amenity types)
 * - Are in proximity to the saved locations
 * - Match current/forecasted weather conditions
 * - Consider local events on the travel date
 * - Are ranked using DeepFM deep learning model
 * 
 * Response includes:
 * - user_id: The requesting user
 * - tripbag: Array of saved place IDs
 * - context_used: Weather, season, time, events data used
 * - tripbag_tags: Tags extracted from saved places
 * - recommendations: Top 5 ranked recommendations with scores
 */
export async function getSmartRecommendationsHandler(req, res) {
    try {
        const { user_id, saved_places, travel_date } = req.body;

        // Validate required fields
        if (!user_id || !saved_places || !Array.isArray(saved_places) || saved_places.length === 0) {
            return res.status(400).json({
                error: "Missing or invalid required fields",
                details: "user_id and saved_places (non-empty array) are required"
            });
        }

        const log = (req && req.log) ? req.log : console;
        log.info('Smart recommendation request', {
            user_id,
            saved_places_count: saved_places.length,
            travel_date: travel_date || 'not provided'
        });

        // Call ML service
        const recommendations = await mlGetSmartRecommendations({
            user_id,
            saved_places,
            travel_date
        });

        res.json(recommendations);

    } catch (error) {
        const log = (req && req.log) ? req.log : console;
        log.error('Smart recommendation error', {
            error: error && error.message,
            stack: error && error.stack,
            response: error.response?.data
        });

        // Pass through ML service errors with appropriate status codes
        if (error.response) {
            return res.status(error.response.status).json({
                error: error.response.data?.detail || error.response.data?.error || 'ML service error',
                details: error.response.data
            });
        }

        res.status(500).json({
            error: 'Failed to get smart recommendations',
            details: error.message
        });
    }
}
