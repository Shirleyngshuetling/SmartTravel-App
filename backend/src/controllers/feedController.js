import { getRecommendedFeed } from "../services/feedService.js";
import {
  mlGetTrending,
  mlGetNearby,
  mlGetDestinationDetails,
} from "../clients/mlClient.js";
import logger from '../utils/logger.js';

/**
 * Get recommended feed for a user.
 * @param {Object} req - Express request
 * @param {Object} res - Express response
 * @returns {Promise<void>} JSON response with category_list and recommendations
 */
export async function recommendedHandler(req, res) {
  try {
    // Support both GET (query params) and POST (body) — POST avoids URL-length limits for exclude_ids
    const source = req.method === 'POST' ? { ...req.query, ...req.body } : req.query;
    const { city, plan_id, exclude_ids, page_size } = source;
    const user_id = req.user.user_id;
    // travel_date is optional — defaults to today for general / in-destination browsing
    const travel_date = source.travel_date || new Date().toISOString().split('T')[0];


    logger.info('/api/feed/recommended - request', { method: req.method, query: req.query });

    if (!user_id || !city) {
      return res.status(400).json({
        error: "Missing required query params: user_id, city",
      });
    }

    const result = await getRecommendedFeed({ user_id, city, travel_date, plan_id, exclude_ids, page_size: page_size ? parseInt(page_size) : undefined });

    const normalizePriceRange = (price_range) => {
      if (!price_range || !price_range.startPrice || !price_range.endPrice) return 'None';
      return `${price_range.startPrice.units}-${price_range.endPrice.units}`;
    }

    // Helper to convert Wikimedia URLs to proxied URLs
    const normalizeImageUrl = (url) => {
      if (!url) return '';
      
      try {
        const baseUrl = process.env.BACKEND_URL || 'http://10.249.94.128:5000';

        // Direct upload.wikimedia.org links — de-thumb and proxy
        if (url.includes('upload.wikimedia.org')) {
          let cleanUrl = url;
          if (url.includes('/thumb/')) {
            const thumbMatch = url.match(/\/wikipedia\/commons\/thumb\/([^/]+\/[^/]+\/[^/]+)\/\d+px-.+$/);
            if (thumbMatch) {
              cleanUrl = `https://upload.wikimedia.org/wikipedia/commons/${thumbMatch[1]}`;
            }
          }
          return `${baseUrl}/api/proxy/image?url=${encodeURIComponent(cleanUrl)}`;
        }

        // commons.wikimedia.org Special:FilePath links — proxy directly
        // (the proxy will follow the redirect to the real upload URL)
        if (url.includes('commons.wikimedia.org')) {
          return `${baseUrl}/api/proxy/image?url=${encodeURIComponent(url)}`;
        }

        return url;
      } catch (e) {
        logger.warn('Error normalizing URL', { error: e && e.message });
        return url;
      }
    };

    // Transform recommendations into the desired format
    const recommendations = (result.recommendations || []).map((item, index) => {
      // image_urls comes as a simple TEXT field from database
      const imageUrl = normalizeImageUrl(item.image_urls || '');

      const priceRange = normalizePriceRange(item.price_range);
      
      return {
        id: item.place_id || String(index + 1),
        google_id: item.google_id || null,
        title: item.place_name || item.name || 'Unknown Place',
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
        lon: item.lon || null,
        // POI metadata for analytics (DeepFM training)
        poi_tags: item.poi_tags || '',
        poi_cuisines: item.poi_cuisines || '',
        popularity_score: item.popularity_score || null,
        city: city
      };
    });

    // Split category_type by semicolon into an array
    recommendations.forEach(item => {
      if (item.category_type && typeof item.category_type === 'string') {
        item.category_type = item.category_type.split(';').map(cat => cat.trim()).filter(cat => cat);
      } else if (!item.category_type) {
        item.category_type = [];
      }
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

    return res.json({ rec_id: result.rec_id, context_used: result.context_used, category_list, recommendations });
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