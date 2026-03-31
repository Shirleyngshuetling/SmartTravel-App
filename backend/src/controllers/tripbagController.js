import { mlGetSmartRecommendations } from "../clients/mlClient.js";
import pool from "../clients/pgClient.js";
import {
    getTripbagByUserAndCity,
    getTripbagByUser,
    addPlaceToTripbag,
    removePlaceFromTripbag,
    updateTripbagItem
} from "../services/tripbagService.js";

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
 *
 * @author - Ethan Williamson (logic and documentation)
 */
export async function getSmartRecommendationsHandler(req, res) {
    try {
        const user_id = req.user.user_id;
        const { saved_places,  travel_date } = req.body;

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
            code: error.code,
            status: error.response?.status,
            stack: error && error.stack,
            response: error.response?.data
        });

        // Handle timeout errors (request exceeded 60 second timeout)
        if (error.code === 'ECONNABORTED' || error.message?.includes('timeout')) {
            return res.status(504).json({
                error: 'Request timeout',
                details: 'The recommendation service is taking too long to respond. Please try again.',
                code: 'ML_SERVICE_TIMEOUT'
            });
        }

        // Handle rate limit errors (429 Too Many Requests)
        if (error.response?.status === 429) {
            return res.status(429).json({
                error: 'Too many requests',
                details: 'Rate limit exceeded on recommendation service. Please wait before retrying.',
                code: 'RATE_LIMIT_EXCEEDED',
                retry_after_seconds: error.response?.headers?.['retry-after'] || 60
            });
        }

        // Handle ML service errors (4xx/5xx responses)
        if (error.response?.status) {
            const mlError = error.response.data;
            return res.status(error.response.status).json({
                error: mlError?.error || 'ML service error',
                details: mlError?.details || mlError?.message || 'An error occurred in the recommendation service',
                code: mlError?.code || 'ML_SERVICE_ERROR',
                status: error.response.status
            });
        }

        // Handle network errors (service unreachable)
        if (error.code === 'ECONNREFUSED' || error.code === 'ENOTFOUND') {
            return res.status(503).json({
                error: 'Service unavailable',
                details: 'The recommendation service is currently unavailable. Please try again later.',
                code: 'ML_SERVICE_UNAVAILABLE'
            });
        }

        // Handle unexpected errors
        res.status(500).json({
            error: 'Failed to get smart recommendations',
            details: 'An unexpected error occurred. Please try again.',
            code: 'UNEXPECTED_ERROR',
            message: error.message
        });
    }
}

/**
 * Get tripbag items for a user, optionally filtered by city.
 * 
 * @param {express.Request} req - Express request object
 * @param {string} req.params.userId - The user ID
 * @param {string} [req.query.city_id] - Optional city ID to filter by
 * @param {string} [req.query.city_name] - Optional city name to filter by (will be resolved to city_id)
 * @param {express.Response} res - Express response object
 * @returns {Promise<void>} Sends the tripbag items or an error response
 */
export async function getTripbagHandler(req, res) {
    try {
        const userId = req.user.user_id;
        let { city_id, city_name } = req.query;

        if (!userId) {
            return res.status(400).json({
                error: "Missing required parameter",
                details: "userId is required"
            });
        }

        const log = (req && req.log) ? req.log : console;

        // If city_name is provided but not city_id, resolve it
        if (city_name && !city_id) {
            try {
                const cityResult = await pool.query(
                    `SELECT city_id FROM cities WHERE LOWER(city_name) = LOWER($1) LIMIT 1`,
                    [city_name]
                );
                
                if (cityResult.rows.length > 0) {
                    city_id = cityResult.rows[0].city_id;
                    log.info('Resolved city_name to city_id', { city_name, city_id });
                } else {
                    log.warn('City not found', { city_name });
                    // City not found - return empty results
                    return res.json({
                        user_id: userId,
                        city_name: city_name,
                        city_id: null,
                        count: 0,
                        items: []
                    });
                }
            } catch (dbError) {
                log.error('Failed to resolve city_name', { error: dbError.message });
                throw dbError;
            }
        }

        log.info('Fetching tripbag', { userId, city_id: city_id || 'all cities' });

        let items;
        if (city_id) {
            items = await getTripbagByUserAndCity(userId, city_id);
        } else {
            items = await getTripbagByUser(userId);
        }

        res.json({
            user_id: userId,
            city_id: city_id || null,
            count: items.length,
            items
        });

    } catch (error) {
        const log = (req && req.log) ? req.log : console;
        log.error('Get tripbag error', {
            error: error && error.message,
            stack: error && error.stack
        });

        res.status(500).json({
            error: 'Failed to get tripbag items',
            details: error.message
        });
    }
}

/**
 * Add a place to the user's tripbag.
 * 
 * @param {express.Request} req - Express request object
 * @param {string} req.body.user_id - The user ID
 * @param {string} req.body.place_id - The place ID to add
 * @param {string} [req.body.notes] - Optional notes for the item
 * @param {express.Response} res - Express response object
 * @returns {Promise<void>} Sends the created tripbag item or an error response
 */
export async function addToTripbagHandler(req, res) {
    try {
        const { place_id, notes } = req.body;
        // Get user_id from authenticated token (preferred) or body (fallback)
        const user_id = req.user?.user_id || req.body.user_id;

        if (!user_id || !place_id) {
            return res.status(400).json({
                error: "Missing required fields",
                details: "user_id (from token) and place_id are required"
            });
        }

        const log = (req && req.log) ? req.log : console;
        log.info('Adding to tripbag', { user_id, place_id });

        const item = await addPlaceToTripbag(user_id, place_id, notes);

        res.status(201).json({
            message: "Place added to tripbag",
            item
        });

    } catch (error) {
        const log = (req && req.log) ? req.log : console;
        log.error('Add to tripbag error', {
            error: error && error.message,
            stack: error && error.stack
        });

        // Handle foreign key constraint errors
        if (error.code === '23503') {
            return res.status(400).json({
                error: 'Invalid user_id or place_id',
                details: 'The specified user or place does not exist'
            });
        }

        res.status(500).json({
            error: 'Failed to add place to tripbag',
            details: error.message
        });
    }
}

/**
 * Remove a place from the user's tripbag (soft delete).
 * Sets removed_at timestamp for ML abandonment tracking.
 * User ID is extracted from JWT token.
 * 
 * @param {express.Request} req - Express request object
 * @param {string} req.params.placeId - The place ID to remove
 * @param {express.Response} res - Express response object
 * @returns {Promise<void>} Sends success message or an error response
 */
export async function removeFromTripbagHandler(req, res) {
    try {
        const userId = req.user.user_id;
        const { placeId } = req.params;

        if (!placeId) {
            return res.status(400).json({
                error: "Missing required parameters",
                details: "placeId is required"
            });
        }

        const log = (req && req.log) ? req.log : console;
        log.info('Removing from tripbag', { userId, placeId });

        const item = await removePlaceFromTripbag(userId, placeId);

        if (!item) {
            return res.status(404).json({
                error: "Item not found",
                details: "The specified place is not in the user's tripbag or was already removed"
            });
        }

        res.json({
            message: "Place removed from tripbag",
            item
        });

    } catch (error) {
        const log = (req && req.log) ? req.log : console;
        log.error('Remove from tripbag error', {
            error: error && error.message,
            stack: error && error.stack
        });

        res.status(500).json({
            error: 'Failed to remove place from tripbag',
            details: error.message
        });
    }
}

/**
 * Update a tripbag item's notes or rating.
 * 
 * @param {express.Request} req - Express request object
 * @param {string} req.params.userId - The user ID
 * @param {string} req.params.placeId - The place ID
 * @param {string} [req.body.notes] - Optional new notes
 * @param {number} [req.body.user_rating] - Optional rating (1-5)
 * @param {express.Response} res - Express response object
 * @returns {Promise<void>} Sends the updated tripbag item or an error response
 */
export async function updateTripbagItemHandler(req, res) {
    try {
        const { userId, placeId } = req.params;
        const { notes, user_rating } = req.body;

        if (!userId || !placeId) {
            return res.status(400).json({
                error: "Missing required parameters",
                details: "userId and placeId are required"
            });
        }

        if (user_rating !== undefined && (user_rating < 1 || user_rating > 5)) {
            return res.status(400).json({
                error: "Invalid rating",
                details: "user_rating must be between 1 and 5"
            });
        }

        const log = (req && req.log) ? req.log : console;
        log.info('Updating tripbag item', { userId, placeId, notes, user_rating });

        const item = await updateTripbagItem(userId, placeId, { notes, user_rating });

        if (!item) {
            return res.status(404).json({
                error: "Item not found",
                details: "The specified place is not in the user's tripbag or was removed"
            });
        }

        res.json({
            message: "Tripbag item updated",
            item
        });

    } catch (error) {
        const log = (req && req.log) ? req.log : console;
        log.error('Update tripbag item error', {
            error: error && error.message,
            stack: error && error.stack
        });

        res.status(500).json({
            error: 'Failed to update tripbag item',
            details: error.message
        });
    }
}
