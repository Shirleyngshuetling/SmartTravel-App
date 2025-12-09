import { getRecommendedFeed } from "../services/feedService.js";
import {
  mlGetTrending,
  mlGetNearby,
  mlGetDestinationDetails,
} from "../clients/mlClient.js";
import { normalizeImageUrl, normalizePriceRange, parseCategoryTypes } from "../utils/placeHelpers.js";
import logger from '../utils/logger.js';

/**
 * Get recommended feed for a user.
 * @param {Object} req - Express request
 * @param {Object} res - Express response
 * @returns {Promise<void>} JSON response with category_list and recommendations
 */
export async function recommendedHandler(req, res) {
  try {
    const { user_id, city, travel_date } = req.query;

    // Log incoming request
    logger.info('/api/feed/recommended - request', { query: req.query });

    if (!user_id || !city || !travel_date) {
      return res.status(400).json({
        error: "Missing required query params: user_id, city, travel_date",
      });
    }

    const result = await getRecommendedFeed({ user_id, city, travel_date });

    // Transform recommendations into the desired format
    const recommendations = (result.recommendations || []).map((item, index) => {
      // image_urls comes as a simple TEXT field from database
      const imageUrl = normalizeImageUrl(item.image_urls || '');

      const priceRange = normalizePriceRange(item.price_range);
      
      return {
        id: item.place_id || String(index + 1),
        google_id: item.google_id || null,
        title: item.place_name || 'Unknown Place',
        location: city,
        rating: item.google_rating || item.popularity_score || 0,
        currentOpeningHours: item.opening_hours || 'None',
        price: priceRange,
        date: travel_date,
        image: imageUrl,
        category: item.category || 'All',
        category_type: item.category_type || null,
        confidence: item.prediction || item.score || 0,
        lat: item.lat || null,
        lon: item.lon || null
      };
    });

    // Split category_type by semicolon into an array using helper
    recommendations.forEach(item => {
      item.category_type = parseCategoryTypes(item.category_type);
    });
    // Count category_types and get top 5
    const categoryCount = {};
    recommendations.forEach(item => {
      if (Array.isArray(item.category_type)) {
      item.category_type.forEach(category => {
        categoryCount[category] = (categoryCount[category] || 0) + 1;
      });
      }
    });

    const category_list = Object.entries(categoryCount)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([category, count]) => ({ category, count }));

    return res.json({ category_list, recommendations });


    return res.json(recommendations);
  } catch (err) {
    logger.error('/api/feed/recommended error', { error: err && err.message, stack: err && err.stack });
    return res.status(500).json({ error: "Internal server error" });
  }
}

/**
 * Get trending destinations for a city.
 * @param {Object} req - Express request
 * @param {Object} res - Express response
 * @returns {Promise<void>} JSON response with trending results
 */
export async function trendingHandler(req, res) {
  try {
    const { city } = req.query;
    logger.info('/api/feed/trending - request', { query: req.query });
    if (!city) {
      return res.status(400).json({ error: "Missing city" });
    }
    const data = await mlGetTrending({ city });
    return res.json({ source: "ml", city, results: data });
  } catch (err) {
    logger.error('/api/feed/trending error', { error: err && err.message, stack: err && err.stack });
    return res.status(500).json({ error: "Internal server error" });
  }
}