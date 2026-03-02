import crypto from "crypto";
import redis from "../utils/redisClient.js";
import getMongo from "../utils/mongoClient.js";
import pool from "../utils/pgClient.js";
import { mlGetRecommended } from "../clients/mlClient.js";
import { getPlaceDetails, getPhotoUrl } from "../utils/googleClient.js";
import logger from '../utils/logger.js';

function buildCtxHash({ city, travel_date, plan_id }) {
  const raw = JSON.stringify({ city, travel_date, plan_id: plan_id || null });
  return crypto.createHash("md5").update(raw).digest("hex").slice(0, 8);
}

export async function getRecommendedFeed({ user_id, city, travel_date, plan_id }) {
  const algo = "deepfm";
  const ctx_hash = buildCtxHash({ city, travel_date, plan_id });

  const cacheKey = `rcache:rec:${user_id}:${city}:${travel_date}:${plan_id || 'no-plan'}:${algo}:${ctx_hash}`;

  // 1. Redis
  const cached = await redis.get(cacheKey);
  if (cached) return { source: "cache", ...JSON.parse(cached) };

  // 2. Call ML
  const mlResponse = await mlGetRecommended({ user_id, city, travel_date, plan_id });

  if (!mlResponse.recommendations?.length)
    throw new Error("ML service returned no recommendations");

  // 3. Generate recommendation ID for tracking
  const recId = `rec_${user_id}_${Date.now()}_${Math.random().toString(36).substring(7)}`;

  // 4. Enrich recommendations with place details from PostgreSQL
  const placeIds = mlResponse.recommendations.map(item => item.place_id);
  
  let enrichedRecommendations = [...mlResponse.recommendations];

  if (placeIds.length > 0) {
    try {
      const placesQuery = await pool.query(
        `SELECT google_id, place_id, place_name, category, category_type, popularity_score, 
         image_urls, lat, lon, description, tags, cuisine, typical_duration_minutes
         FROM places_of_interest
         WHERE place_id = ANY($1)`,
        [placeIds]
      );

      // Create a map of place details
      const placeDetailsMap = new Map(
        placesQuery.rows.map(p => [p.place_id, p])
      );

      // Merge ML predictions with place details from PostgreSQL
      enrichedRecommendations = mlResponse.recommendations.map(item => ({
        ...item,
        ...(placeDetailsMap.get(item.place_id) || {})
      }));

    } catch (err) {
      logger.error('Error enriching recommendations from PostgreSQL', { error: err && err.message, stack: err && err.stack });
    }
  }

  // 5. Insert into Mongo with enriched data (for fine-tuning)
  try {
    const mongo = await getMongo();
    const logs = mongo.collection("recommendation_logs");

    // Build item objects with explicit type handling
    const items = enrichedRecommendations.map((item, idx) => ({
      place_id: String(item.place_id || ""),
      rank: idx + 1,
      prediction: item.prediction != null ? Number(item.prediction) : (item.score != null ? Number(item.score) : null),
      poi_name: String(item.place_name || "Unknown"),
      poi_category: String(item.category || "unknown"),
      poi_city: String(city),
      poi_tags: Array.isArray(item.tags) ? item.tags.join("|") : String(item.tags || ""),
      poi_cuisines: String(item.cuisine || ""),
      poi_popularity_score: Number(item.popularity_score || 0.5),
      tag_match_ratio: Number(item.tag_match_ratio || 0),
      weighted_match_score: Number(item.weighted_match_score || 0),
    }));

    const doc = {
      rec_id: recId,
      ts: new Date(),
      user_id: String(user_id),
      city: String(city),
      travel_date: String(travel_date),
      plan_id: plan_id ? String(plan_id) : null,
      algo: { name: String(algo), version: "v2" },
      user_features: mlResponse.user_features || {},
      context: mlResponse.context_used || mlResponse.context || {},
      items,
    };

    // DEBUG: Log document structure and types
    logger.silly('Mongo insert DEBUG - top level fields', {
      rec_id: { value: doc.rec_id, type: typeof doc.rec_id },
      ts: { value: doc.ts, type: typeof doc.ts, isDate: doc.ts instanceof Date },
      user_id: { value: doc.user_id, type: typeof doc.user_id },
      city: { value: doc.city, type: typeof doc.city },
      travel_date: { value: doc.travel_date, type: typeof doc.travel_date },
      plan_id: { value: doc.plan_id, type: typeof doc.plan_id },
      algo: { value: doc.algo, type: typeof doc.algo },
      user_features_type: typeof doc.user_features,
      context_type: typeof doc.context,
      items_length: doc.items.length,
    });

    // DEBUG: Log first item's field types
    if (doc.items.length > 0) {
      const firstItem = doc.items[0];
      logger.silly('Mongo insert DEBUG - first item fields', {
        place_id: { value: firstItem.place_id, type: typeof firstItem.place_id },
        rank: { value: firstItem.rank, type: typeof firstItem.rank },
        prediction: { value: firstItem.prediction, type: typeof firstItem.prediction },
        poi_name: { value: firstItem.poi_name, type: typeof firstItem.poi_name },
        poi_category: { value: firstItem.poi_category, type: typeof firstItem.poi_category },
        poi_city: { value: firstItem.poi_city, type: typeof firstItem.poi_city },
        poi_tags: { value: firstItem.poi_tags, type: typeof firstItem.poi_tags },
        poi_cuisines: { value: firstItem.poi_cuisines, type: typeof firstItem.poi_cuisines },
        poi_popularity_score: { value: firstItem.poi_popularity_score, type: typeof firstItem.poi_popularity_score },
        tag_match_ratio: { value: firstItem.tag_match_ratio, type: typeof firstItem.tag_match_ratio },
        weighted_match_score: { value: firstItem.weighted_match_score, type: typeof firstItem.weighted_match_score },
      });
    }

    // DEBUG: Log user_features and context
    logger.silly('Mongo insert DEBUG - user_features', { user_features: doc.user_features });
    logger.silly('Mongo insert DEBUG - context', { context: doc.context });

    await logs.insertOne(doc);
  } catch (err) {
    logger.error('Mongo insert error', { error: err && err.message, stack: err && err.stack });
  }

  // 6. Optionally enrich with Google API data (if enabled)
  const enableGoogleApi = process.env.ENABLE_GOOGLE_API === 'true';
  
  if (enableGoogleApi && placeIds.length > 0) {
    try {
      enrichedRecommendations = await Promise.all(enrichedRecommendations.map(async (item) => {
        if (!item.google_id) return item;

        try {
          const details = await getPlaceDetails(item.google_id);
          if (!details) return item;

          const updates = {};

          // Image (if missing)
          if ((!item.image_urls || item.image_urls.length === 0) && details.photos && details.photos.length > 0) {
            const photoUrl = getPhotoUrl(details.photos[0].name);
            if (photoUrl) {
              updates.image_urls = photoUrl;
            }
          }

          // Opening Hours
          if (details.currentOpeningHours) {
            updates.opening_hours = details.currentOpeningHours;
          }

          // Price Range
          if (details.priceRange) {
            updates.price_range = details.priceRange;
          }

          // Rating
          if (details.rating) {
            updates.google_rating = details.rating;
          }

          return { ...item, ...updates };
        } catch (gErr) {
          logger.warn(`Failed to fetch Google details for ${item.place_id}`, { error: gErr && gErr.message });
          return item;
        }
      }));
    } catch (err) {
      logger.error('Error enriching with Google API', { error: err && err.message, stack: err && err.stack });
    }
  }

  const payload = {
    rec_id: recId,
    timestamp: mlResponse.timestamp,
    user: user_id,
    city,
    // ML service returns context_used — store under both keys
    context_used: mlResponse.context_used || mlResponse.context || null,
    recommendations: enrichedRecommendations,
  };

  await redis.setex(cacheKey, 5, JSON.stringify(payload));

  return { source: "ml", ...payload };
}
