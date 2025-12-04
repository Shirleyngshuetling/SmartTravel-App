// import from destination service
import {
    getDestinationDetails,
    getNearbyDestinations,
    getRecommendationScore,
    searchDestinations
} from "../services/destinationService.js";

/**
 * Get details for a destination by id.
 * @param {import('express').Request} req - Express request (expects query.id)
 * @param {import('express').Response} res - Express response
 * @returns {Promise<void>} JSON response with destination details
 */
export const destinationDetailsHandler = async (req, res) => {
    const { id } = req.query;
    if (!id) return res.status(400).json({ message: "Destination ID is required" });
    
    const destinationDetails = await getDestinationDetails(id);
    
    res.json(destinationDetails);
}

/**
 * Get destinations nearby a given destination id.
 * @param {import('express').Request} req - Express request (expects query.id)
 * @param {import('express').Response} res - Express response
 * @returns {Promise<void>} JSON response with nearby destinations
 */
export const nearbyDestinationsHandler = async (req, res) => {
    const { id } = req.query;
    if (!id) return res.status(400).json({ message: "Destination ID is required" });

    const nearbyDestinations = await getNearbyDestinations(id);
    
    res.json(nearbyDestinations);
}

/**
 * Search destinations by query string.
 * @param {import('express').Request} req - Express request (expects query.query)
 * @param {import('express').Response} res - Express response
 * @returns {Promise<void>} JSON response with search results
 */
export const destinationSearchHandler = async (req, res) => {
    const { query } = req.query;
    if (!query) return res.status(400).json({ message: "Search query is required" });

    const searchResults = await searchDestinations(query);
    
    res.json(searchResults);
}