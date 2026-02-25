import crypto from "crypto";
import redis from "../utils/redisClient.js";
import getMongo from "../utils/mongoClient.js";
import pool from "../utils/pgClient.js";
import { mlGetRecommended } from "../clients/mlClient.js";
import { getPlaceDetails, getPhotoUrl } from "../utils/googleClient.js";
import logger from '../utils/logger.js';

function buildCtxHash({ city, travel_date }) {
  const raw = JSON.stringify({ city, travel_date });
  return crypto.createHash("md5").update(raw).digest("hex").slice(0, 8);
}

export async function getRecommendedFeed({ user_id, city, travel_date }) {
  const algo = "deepfm";
  const ctx_hash = buildCtxHash({ city, travel_date });

  const cacheKey = `rcache:rec:${user_id}:${city}:${travel_date}:${algo}:${ctx_hash}`;

  // 1. Redis
  const cached = await redis.get(cacheKey);
  if (cached) return { source: "cache", ...JSON.parse(cached) };

  // 2. Call ML
  const mlResponse = await mlGetRecommended({ user_id, city, travel_date });

  if (!mlResponse.recommendations?.length)
    throw new Error("ML service returned no recommendations");

  // 3. Insert into Postgres (optional - skip if user doesn't exist)
  const client = await pool.connect();
  let recId = null;

  try {
    await client.query("BEGIN");

    // Check if user exists first
    const userCheck = await client.query(
      `SELECT user_id FROM users WHERE user_id = $1`,
      [user_id]
    );

    if (userCheck.rows.length === 0) {
      logger.warn(`User ${user_id} not found in database, skipping Postgres insert`);
      await client.query("ROLLBACK");
    } else {
      const res = await client.query(
        `INSERT INTO recommendations
        (user_id, city_id, weather_id, generated_at, travel_date, algorithm)
        VALUES (
          $1,
          (SELECT city_id FROM cities WHERE LOWER(city_name)=LOWER($2) LIMIT 1),
          NULL,
          NOW(),
          $3,
          $4
        )
        RETURNING rec_id`,
        [user_id, city, travel_date, algo]
      );

      recId = res.rows[0].rec_id;

      // Get city_id for place insertion
      const cityResult = await client.query(
        `SELECT city_id FROM cities WHERE LOWER(city_name)=LOWER($1) LIMIT 1`,
        [city]
      );
      const cityId = cityResult.rows[0]?.city_id;

      // Insert places into places_of_interest and recommendation_places
      for (const [i, item] of mlResponse.recommendations.entries()) {
        try {

          // Then insert into recommendation_places
          await client.query(
            `INSERT INTO recommendation_places
            (rec_id, place_id, rank, confidence_score)
            VALUES ($1, $2, $3, $4)`,
            [recId, item.place_id, i + 1, item.prediction || item.score]
          );
        } catch (placeErr) {
          logger.warn(`Skipping place ${item.place_id}`, { error: placeErr && placeErr.message });
        }
      }

      await client.query("COMMIT");
    }
  } catch (err) {
    await client.query("ROLLBACK");
    logger.error('Postgres error', { error: err && err.message, stack: err && err.stack });
  } finally {
    client.release();
  }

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

    await logs.insertOne({
      rec_id: recId,
      ts: new Date(),
      user_id,
      city,
      travel_date,
      plan_id: null,  // TODO: pass plan_id when available
      algo: { name: algo, version: "v2" },
      // User features snapshot (for fine-tuning)
      user_features: mlResponse.user_features || {},
      // Context at recommendation time
      context: mlResponse.context_used || mlResponse.context,
      // Recommendations with enriched POI features from PostgreSQL
      items: enrichedRecommendations.map((item, idx) => ({
        place_id: item.place_id,
        rank: idx + 1,
        prediction: item.prediction || item.score,
        poi_name: item.place_name || "Unknown",
        poi_category: item.category || "unknown",
        poi_city: city,
        poi_tags: Array.isArray(item.tags) ? item.tags.join("|") : (item.tags || ""),
        poi_cuisines: item.cuisine || "",
        poi_popularity_score: item.popularity_score || 0.5,
        tag_match_ratio: item.tag_match_ratio || 0,
        weighted_match_score: item.weighted_match_score || 0,
      })),
    });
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
    context: mlResponse.context,
    recommendations: enrichedRecommendations,
  };

  await redis.setex(cacheKey, 1800, JSON.stringify(payload));

  return { source: "ml", ...payload };
}
