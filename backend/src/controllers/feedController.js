import { getRecommendedFeed } from "../services/feedService.js";
import {
  mlGetTrending,
  mlGetNearby,
  mlGetDestinationDetails,
} from "../clients/mlClient.js";

/**
 * This function fetches personalised recommendations from the feedService, then normalises fields and image URLs.
 * @param req - Express request object
 * @param res - Express response object
 * @returns {Promise<*>} - the JSON response containing formatted recommendations.
 * @author: Shirley Ng Shuet Ling (logic), Ethan Williamson (logic) and Elizabeth Hickmott (psyeh8- documentation and logic)
 */
export async function recommendedHandler(req, res) {
    //GET /api/feed/recommended
    try {
    const { user_id, city, travel_date } = req.query;

    //Validates that the parameters are all there as they are required.
    if (!user_id || !city || !travel_date) {
      return res.status(400).json({
        error: "Missing required query params: user_id, city, travel_date",
      });
    }

    //Calls the service to get ml and db to get the recommendations.
    const result = await getRecommendedFeed({ user_id, city, travel_date });

        /**This is a helper to convert Wikimedia URLs to proxied URLs
         * @param url - the original image url
         * @returns {*|string} - normalised URL
         * @author: Shirley Ng Shuet Ling (logic - used AI) and Elizabeth Hickmott (psyeh8- documentation)
         */
    const normalizeImageUrl = (url) => {
      if (!url) return '';
      
      try {
        // Convert Wikimedia URLs to use our proxy endpoint
        if (url.includes('upload.wikimedia.org')) {
          // Remove /thumb/ URLs and convert to direct links first
          let cleanUrl = url;
          //Check that they use the structure (/thumb) to transform the original path
          if (url.includes('/thumb/')) {
            const thumbMatch = url.match(/\/wikipedia\/commons\/thumb\/([^/]+\/[^/]+\/[^/]+)\/\d+px-.+$/);
            if (thumbMatch) {
              cleanUrl = `https://upload.wikimedia.org/wikipedia/commons/${thumbMatch[1]}`;
            }
          }

          // Encode the URL to pass as query parameter
          const encodedUrl = encodeURIComponent(cleanUrl);

          // Use environment variable or default to the network IP
          const baseUrl = process.env.BASE_URL || 'http://10.249.94.128:5000';

          return `${baseUrl}/api/proxy/image?url=${encodedUrl}`;
        }
        return url;
      } catch (e) {
        console.error('Error normalizing URL:', e);
        return url;
      }
    };

    // Transform recommendations into the desired format
    const recommendations = (result.recommendations || []).map((item, index) => {
      // image_urls comes as a simple TEXT field from database
      const imageUrl = normalizeImageUrl(item.image_urls || '');
      
      return {
        id: item.place_id || String(index + 1), // fallback for missing IDs
        google_id: item.google_id || null,
        title: item.place_name || 'Unknown Place',
        location: city,
        rating: item.popularity_score || 0,
        price: item.price_range || 0,
        date: travel_date,
        image: imageUrl,
        category: item.category || 'All',
        category_type: item.category_type || null,
        confidence: item.prediction || item.score || 0,
        lat: item.lat || null,
        lon: item.lon || null
      };
    });


    return res.json(recommendations);
  } catch (err) {
    console.error("❌ /api/feed/recommended error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
}

/**
 * This function retrieves trending destinations for a given city from the ML service.
 * @param req - Express request object
 * @param res - Express response object
 * @returns {Promise<*>} - the JSON response containing formatted recommendations.
 * @author: Shirley Ng Shuet Ling (logic - used AI) and Elizabeth Hickmott (psyeh8- documentation and logic)
 */
export async function trendingHandler(req, res) {
  try {
    const { city } = req.query;
    if (!city) { //Validates the required parameter
      return res.status(400).json({ error: "Missing city" });
    }
    const data = await mlGetTrending({ city }); //Calls the ML service
    return res.json({ source: "ml", city, results: data });
  } catch (err) {
    console.error("❌ /api/feed/trending error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
}

/**
 * This retrieves nearby locations within a city using the ML service.
 * @param req - Express request object
 * @param res - Express response object
 * @returns {Promise<*>} - the JSON response containing formatted recommendations.
 * @author: Shirley Ng Shuet Ling (logic - used AI) and Elizabeth Hickmott (psyeh8- documentation)
 */
export async function nearbyHandler(req, res) {
  try {
    const { city } = req.query;
    if (!city) { //Validates the required parameter
      return res.status(400).json({ error: "Missing city" });
    }
    const data = await mlGetNearby({ city }); //Ml service call
    return res.json({ source: "ml", city, results: data });
  } catch (err) {
    console.error("❌ /api/feed/nearby error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
}
