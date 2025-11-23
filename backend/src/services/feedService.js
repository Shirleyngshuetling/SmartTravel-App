import crypto from "crypto";
import redis from "../utils/redisClient.js";
import getMongo from "../utils/mongoClient.js";
import pool from "../utils/pgClient.js";
import { mlGetRecommended } from "../clients/mlClient.js";
import { getPlacePhotos, isGooglePlaceId, extractGooglePlaceId } from "../clients/googlePlacesClient.js";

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
      console.warn(`⚠️  User ${user_id} not found in database, skipping Postgres insert`);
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
          // Fetch photos from Google Places API if it's a Google place
          let imageUrls = item.image_urls || item.photos || null;
          
          if (isGooglePlaceId(item.place_id) && !imageUrls) {
            const googlePlaceId = extractGooglePlaceId(item.place_id);
            if (googlePlaceId) {
              console.log(`📸 Fetching photos for Google place: ${item.place_name}`);
              const photos = await getPlacePhotos(googlePlaceId, 5);
              if (photos.length > 0) {
                imageUrls = photos;
              }
            }
          }

          // First, ensure the place exists in places_of_interest
          if (cityId) {
            await client.query(
              `INSERT INTO places_of_interest 
              (place_id, city_id, place_name, category, place_rating, price_level, 
               address, lat, lon, description, image_urls)
              VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
              ON CONFLICT (place_id) DO UPDATE SET
                place_name = EXCLUDED.place_name,
                category = EXCLUDED.category,
                place_rating = EXCLUDED.place_rating,
                price_level = EXCLUDED.price_level,
                address = COALESCE(EXCLUDED.address, places_of_interest.address),
                lat = COALESCE(EXCLUDED.lat, places_of_interest.lat),
                lon = COALESCE(EXCLUDED.lon, places_of_interest.lon),
                description = COALESCE(EXCLUDED.description, places_of_interest.description),
                image_urls = COALESCE(EXCLUDED.image_urls, places_of_interest.image_urls),
                updated_at = CURRENT_TIMESTAMP`,
              [
                item.place_id,
                cityId,
                item.place_name || item.name || 'Unknown',
                item.category || 'other',
                item.place_rating || item.rating || null,
                item.price_level || null,
                item.address || item.formatted_address || null,
                item.lat || item.latitude || null,
                item.lon || item.lng || item.longitude || null,
                item.description || null,
                imageUrls
              ]
            );
          }

          // Then insert into recommendation_places
          await client.query(
            `INSERT INTO recommendation_places
            (rec_id, place_id, rank, confidence_score)
            VALUES ($1, $2, $3, $4)`,
            [recId, item.place_id, i + 1, item.prediction || item.score]
          );
        } catch (placeErr) {
          console.warn(`⚠️  Skipping place ${item.place_id}:`, placeErr.message);
        }
      }

      await client.query("COMMIT");
    }
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("❌ Postgres error:", err);
  } finally {
    client.release();
  }

  // 4. Insert into Mongo
  try {
    const mongo = await getMongo();
    const logs = mongo.collection("recommendation_logs");

    await logs.insertOne({
      rec_id: recId,
      ts: new Date(),
      user_id,
      city,
      travel_date,
      algo: { name: algo, version: "v1" },
      context: mlResponse.context,
      items: mlResponse.recommendations,
    });
  } catch (err) {
    console.error("❌ Mongo insert error:", err);
  }

  // 5. Enrich recommendations with place details
  const placeIds = mlResponse.recommendations.map(item => item.place_id);
  
  let enrichedRecommendations = [...mlResponse.recommendations];

  if (placeIds.length > 0) {
    try {
      const placesQuery = await pool.query(
        `SELECT place_id, place_name, category, address, place_rating, 
                price_range, price_level, image_urls, description, lat, lon
         FROM places_of_interest
         WHERE place_id = ANY($1)`,
        [placeIds]
      );

      // Create a map of place details
      const placeDetailsMap = new Map(
        placesQuery.rows.map(p => [p.place_id, p])
      );

      // Merge ML predictions with place details
      enrichedRecommendations = mlResponse.recommendations.map(item => ({
        ...item,
        ...(placeDetailsMap.get(item.place_id) || {})
      }));
    } catch (err) {
      console.error("❌ Error enriching recommendations:", err);
    }
  }

  // 6. Cache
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
