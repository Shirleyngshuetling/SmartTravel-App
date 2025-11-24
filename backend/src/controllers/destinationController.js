// import from destination service
import {
    getDestinationDetails,
    getNearbyDestinations,
    getRecommendationScore,
    searchDestinations
} from "../services/destinationService.js";

export const destinationDetailsHandler = async (req, res) => {
    const { id } = req.query;
    if (!id) return res.status(400).json({ message: "Destination ID is required" });
    
    const destinationDetails = await getDestinationDetails(id);
    
    res.json(destinationDetails);
}


export const nearbyDestinationsHandler = async (req, res) => {
    const { id } = req.query;
    if (!id) return res.status(400).json({ message: "Destination ID is required" });



    const nearbyDestinations = await getNearbyDestinations(id);
    
    res.json(nearbyDestinations);
}

export const recommendationScoreHandler = async (req, res) => { 
    const { id } = req.query;
    if (!id) return res.status(400).json({ message: "Destination ID is required" });
    
    const recommendationScore = await getRecommendationScore(id);
    
    res.json(recommendationScore);
}

export const destinationSearchHandler = async (req, res) => {
    const { query } = req.query;
    if (!query) return res.status(400).json({ message: "Search query is required" });

    const searchResults = await searchDestinations(query);
    
    res.json(searchResults);
}