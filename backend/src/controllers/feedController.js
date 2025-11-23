import { getRecommendedFeed } from "../services/feedService.js";
import {
  mlGetTrending,
  mlGetNearby,
  mlGetDestinationDetails,
} from "../clients/mlClient.js";

export async function recommendedHandler(req, res) {
  try {
    const { user_id, city, travel_date } = req.query;

    if (!user_id || !city || !travel_date) {
      return res.status(400).json({
        error: "Missing required query params: user_id, city, travel_date",
      });
    }

    const result = await getRecommendedFeed({ user_id, city, travel_date });

    // Transform recommendations into the desired format
    const recommendations = (result.recommendations || []).map((item, index) => ({
      id: item.place_id || String(index + 1),
      title: item.place_name || item.name || 'Unknown Place',
      location: item.address || item.location || city,
      rating: item.place_rating || item.rating || 0,
      price: item.price_range || item.price || 0,
      date: travel_date,
      image: item.image_urls?.[0] || item.image || '',
      category: item.category || 'All',
      confidence: item.prediction || item.confidence_score || 0
    }));

    // Fetch detailed information for each recommendation
    const enrichedRecommendations = await Promise.all(
      recommendations.map(async (rec) => {
        try {
          const details = await mlGetDestinationDetails({ place_id: rec.id });
          return {
            ...rec,
            ...details,
            // Preserve our formatted fields and override with details if available
            id: rec.id, // Keep original id
            title: details.place_name || rec.title,
            location: details.address || rec.location,
            rating: details.place_rating ?? rec.rating,
            price: details.price_range || details.price_level || rec.price,
            image: details.image_urls?.[0] || rec.image,
            category: details.category || rec.category,
            confidence: rec.confidence, // Keep ML confidence score
          };
        } catch (error) {
          console.error(`⚠️  Failed to fetch details for place ${rec.id}:`, error.message);
          // Return original recommendation if details fetch fails
          return rec;
        }
      })
    );

    return res.json(enrichedRecommendations);
  } catch (err) {
    console.error("❌ /api/feed/recommended error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
}

export async function trendingHandler(req, res) {
  try {
    const { city } = req.query;
    if (!city) {
      return res.status(400).json({ error: "Missing city" });
    }
    const data = await mlGetTrending({ city });
    return res.json({ source: "ml", city, results: data });
  } catch (err) {
    console.error("❌ /api/feed/trending error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
}

export async function nearbyHandler(req, res) {
  try {
    const { city } = req.query;
    if (!city) {
      return res.status(400).json({ error: "Missing city" });
    }
    const data = await mlGetNearby({ city });
    return res.json({ source: "ml", city, results: data });
  } catch (err) {
    console.error("❌ /api/feed/nearby error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
}
