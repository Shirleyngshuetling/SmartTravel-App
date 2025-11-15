import { getRecommendedFeed } from "../services/feedService.js";
import {
  mlGetTrending,
  mlGetNearby,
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

    // 

    return res.json(result);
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
