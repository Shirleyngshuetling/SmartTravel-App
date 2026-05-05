import { getRecommendedFeed } from "../services/feedService.js";
import { mlGetWeatherAlerts } from "../clients/mlClient.js";
import logger from '../utils/logger.js';

/**
 * Get recommended feed for a user.
 * @param {Object} req - Express request
 * @param {Object} res - Express response
 * @returns {Promise<void>} JSON response with category_list and recommendations
 * @author: Ethan Williamson and Shirley Ng Shuet Ling (logic)
 */
export async function recommendedHandler(req, res) {
  try {
    // Support both GET (query params) and POST (body) — POST avoids URL-length limits for exclude_ids
    const source = req.method === 'POST' ? { ...req.query, ...req.body } : req.query;
    const { city, plan_id, exclude_ids, page_size, travel_end_date } = source;
    const user_id = req.user.user_id;
    // travel_date is optional — defaults to today for general / in-destination browsing
    const travel_date = source.travel_date || new Date().toISOString().split('T')[0];


    logger.info('/api/feed/recommended - request', { method: req.method, query: req.query });

    if (!user_id || !city) {
      return res.status(400).json({
        error: "Missing required query params: user_id, city",
      });
    }

    const result = await getRecommendedFeed({ user_id, city, travel_date, travel_end_date, plan_id, exclude_ids, page_size: page_size ? parseInt(page_size) : undefined });

    const normalizePriceRange = (price_range) => {
      if (!price_range || !price_range.startPrice || !price_range.endPrice) return 'None';
      return `${price_range.startPrice.units}-${price_range.endPrice.units}`;
    }

    // Helper to convert Wikimedia URLs to relative proxy paths.
    // Returning relative paths keeps the host out of the response so the
    // frontend can prepend the correct API_BASE_URL via resolveImageUrl().
    // Requests thumbnails (400px) instead of full-size originals to avoid
    // timeouts on large images and improve mobile load times.
    const WIKI_THUMB_WIDTH = 400;

    const normalizeImageUrl = (url) => {
      if (!url) return '';

      try {
        // Direct upload.wikimedia.org links — request a thumbnail for faster loading
        if (url.includes('upload.wikimedia.org')) {
          let cleanUrl = url;
          if (url.includes('/thumb/')) {
            // Already a thumbnail — use as-is
          } else {
            // Convert original to thumbnail:
            //   .../commons/a/ab/File.jpg  →  .../commons/thumb/a/ab/File.jpg/400px-File.jpg
            const filename = url.split('/').pop();
            if (filename && url.includes('/wikipedia/commons/')) {
              cleanUrl = url.replace('/wikipedia/commons/', '/wikipedia/commons/thumb/')
                + `/${WIKI_THUMB_WIDTH}px-${filename}`;
            }
          }
          return `/api/proxy/image?url=${encodeURIComponent(cleanUrl)}`;
        }

        // commons.wikimedia.org Special:FilePath links — width param for thumbnail
        if (url.includes('commons.wikimedia.org')) {
          let thumbUrl = url;
          if (url.includes('Special:FilePath') && !url.includes('width=')) {
            const separator = url.includes('?') ? '&' : '?';
            thumbUrl = `${url}${separator}width=${WIKI_THUMB_WIDTH}`;
          }
          return `/api/proxy/image?url=${encodeURIComponent(thumbUrl)}`;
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
        tags: item.tags,
        date: travel_date,
        image: imageUrl,
        category: item.category || 'All',
        prediction: item.prediction || item.score || 0,
        cuisine: item.cuisine,
        lat: item.lat || null,
        lon: item.lon || null,
        // POI metadata for analytics (DeepFM training)
        poi_tags: item.poi_tags,
        poi_cuisines: item.poi_cuisines,
        popularity_score: item.popularity_score || null,
        city: city
      };
    });

    // Defensive dedupe by place id while preserving ranking order
    const seenRecIds = new Set();
    const uniqueRecommendations = recommendations.filter((item) => {
      const id = String(item.id || '').trim();
      if (!id || seenRecIds.has(id)) return false;
      seenRecIds.add(id);
      return true;
    });

    // Count tags and get top 5
    const categoryCount = {};
    uniqueRecommendations.forEach(item => {
      if (Array.isArray(item.tags)) {
      item.tags.forEach(category => {
        categoryCount[category] = (categoryCount[category] || 0) + 1;
      });
      }
    });

    // Sort categories by count and take top 5 (this is displayed at the top of the explore page)
    const category_list = Object.entries(categoryCount)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([category, count]) => ({ category, count }));

    return res.json({ rec_id: result.rec_id, context_used: result.context_used, category_list, recommendations: uniqueRecommendations });
  } catch (err) {
    logger.error('/api/feed/recommended error', { error: err && err.message, stack: err && err.stack });
    return res.status(500).json({ error: "Internal server error" });
  }
}

/**
 * Get weather-alert-based recommendations for a trip date range.
 * Proxies to the ML service which detects significant weather events
 * and returns tailored recommendations for those days.
 */
export async function weatherAlertsHandler(req, res) {
  try {
    const { city, start_date, end_date, plan_id } = req.body;
    const user_id = req.user.user_id;

    logger.info('/api/feed/weather_alerts request', { user_id, city, start_date, end_date, plan_id });

    if (!user_id || !city || !start_date || !end_date) {
      logger.warn('/api/feed/weather_alerts missing params', { user_id, city, start_date, end_date });
      return res.status(400).json({ error: "Missing required params: city, start_date, end_date" });
    }

    const result = await mlGetWeatherAlerts({ user_id, city, start_date, end_date, plan_id });
    logger.info('/api/feed/weather_alerts success', { alert_count: result?.alerts?.length ?? 0 });
    return res.json(result);
  } catch (err) {
    logger.error('/api/feed/weather_alerts error', { error: err?.message, stack: err?.stack });
    return res.status(500).json({ error: "Internal server error", alerts: [] });
  }
}