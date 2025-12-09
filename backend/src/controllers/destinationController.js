// import from destination service
import {
    getDestinationDetails,
    getNearbyDestinations,
    searchDestinations
} from "../services/destinationService.js";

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
    
    const destinationDetails = await getDestinationDetails(id);
    
    res.json(destinationDetails);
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

    const nearbyDestinations = await getNearbyDestinations(id);
    
    res.json(nearbyDestinations);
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

    const searchResults = await searchDestinations(query);
    
    res.json(searchResults);
}