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

export async function getRecommendedFeed({ user_id, city, travel_date, plan_id, exclude_ids, page_size }) {
  const algo = "deepfm";
  const ctx_hash = buildCtxHash({ city, travel_date, plan_id });

  // Include exclude_ids hash in cache key so paginated requests get separate caches
  const excludeHash = exclude_ids ? crypto.createHash("md5").update(exclude_ids).digest("hex").slice(0, 8) : 'none';
  const cacheKey = `rcache:rec:${user_id}:${city}:${travel_date}:${plan_id || 'no-plan'}:${algo}:${ctx_hash}:ex${excludeHash}`;

  // 1. Redis
  const cached = await redis.get(cacheKey);
  if (cached) return { source: "cache", ...JSON.parse(cached) };

  // 2. Call ML
  const mlResponse = await mlGetRecommended({ user_id, city, travel_date, plan_id, exclude_ids, limit: page_size });

  if (!mlResponse.recommendations?.length)
    throw new Error("ML service returned no recommendations");

  // 3. Generate recommendation ID for tracking
  const recId = `rec_${user_id}_${Date.now()}_${Math.random().toString(36).substring(7)}`;

  // 3.5. Fetch behavioral features from feature_store (null for first-time / cold-start users)
  const mongo = await getMongo();
  let behavioralFeatures = {
    avg_dwell_ms:             null,
    avg_card_dwell_ms:        null,
    avg_modal_dwell_ms:       null,
    avg_roadmap_dwell_ms:     null,
    click_through_rate:       null,
    total_clicks:             null,
    total_impressions:        null,
    tripbag_retention_rate:   null,
    navigate_count:           null,
    manual_reorder_count:     null,
    ai_sort_count:            null,
    avg_session_duration_ms:  null,
    total_sessions:           null,
    avg_dwell_ms_by_category: null,
    category_interactions:    null,
    user_ctr_last_week:       null,
    last_modal_dwell_ms:      null,
    user_click_count_session: null,
    user_age:                 null,
    hour_sin:                 null,
    hour_cos:                 null,
    total_events:             null,
    navigate_rate:            null,
    planning_intensity_ratio: null,
    user_session_ctr:         null,
  };
  try {
    const fs = mongo.collection("feature_store");

    // Always fetch user-level features (null-plan general browsing)
    const userFeatDoc = await fs.findOne({
      type: "user_features",
      user_id: String(user_id),
      plan_id: null,
    });

    // When inside a plan, also check plan-specific features
    const planFeatDoc = plan_id
      ? await fs.findOne({ type: "plan_features", user_id: String(user_id), plan_id: String(plan_id) })
      : null;

    // Prefer user-level doc (richer session history); plan doc fills any gaps
    const featDoc = userFeatDoc || planFeatDoc;
    if (featDoc) {
      behavioralFeatures = {
        avg_dwell_ms:             featDoc.avg_dwell_ms             ?? null,
        avg_card_dwell_ms:        featDoc.avg_card_dwell_ms        ?? null,
        avg_modal_dwell_ms:       featDoc.avg_modal_dwell_ms       ?? null,
        avg_roadmap_dwell_ms:     featDoc.avg_roadmap_dwell_ms     ?? null,
        click_through_rate:       featDoc.click_through_rate       ?? null,
        total_clicks:             featDoc.total_clicks        != null ? Number(featDoc.total_clicks)        : null,
        total_impressions:        featDoc.total_impressions   != null ? Number(featDoc.total_impressions)   : null,
        tripbag_retention_rate:   featDoc.tripbag_retention_rate   ?? null,
        navigate_count:           featDoc.navigate_count      != null ? Number(featDoc.navigate_count)      : null,
        manual_reorder_count:     featDoc.manual_reorder_count!= null ? Number(featDoc.manual_reorder_count): null,
        ai_sort_count:            featDoc.ai_sort_count       != null ? Number(featDoc.ai_sort_count)       : null,
        avg_session_duration_ms:  featDoc.avg_session_duration_ms  ?? null,
        total_sessions:           featDoc.total_sessions      != null ? Number(featDoc.total_sessions)      : null,
        avg_dwell_ms_by_category: featDoc.avg_dwell_ms_by_category ?? null,
        category_interactions:    featDoc.category_interactions    ?? null,
        user_ctr_last_week:       featDoc.user_ctr_last_week       ?? null,
        last_modal_dwell_ms:      featDoc.last_modal_dwell_ms      ?? null,
        user_click_count_session: featDoc.user_click_count_session != null ? Number(featDoc.user_click_count_session) : null,
        user_age:                 featDoc.user_age           != null ? Number(featDoc.user_age)             : null,
        hour_sin:                 featDoc.hour_sin                 ?? null,
        hour_cos:                 featDoc.hour_cos                 ?? null,
        total_events:             featDoc.total_events        != null ? Number(featDoc.total_events)        : null,
        navigate_rate:            featDoc.navigate_rate            ?? null,
        planning_intensity_ratio: featDoc.planning_intensity_ratio ?? null,
        user_session_ctr:         featDoc.user_session_ctr         ?? null,
      };
      logger.debug('Loaded behavioral features from feature_store', { user_id, plan_id, source: userFeatDoc ? 'user_features' : 'plan_features' });
    } else {
      logger.debug('No feature_store doc found — cold-start user, behavioral features will be null', { user_id, plan_id });
    }
  } catch (err) {
    logger.warn('Could not fetch behavioral features from feature_store', { error: err && err.message });
  }

  // Resolve age: prefer feature_store (computed at aggregation) then ML snapshot
  const userAge = behavioralFeatures.user_age ?? mlResponse.user_features?.age ?? null;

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
    const logs = mongo.collection("recommendation_logs");

    // Fetch global POI CTR for each recommended place from poi_behavioral_stats
    const poiCtrMap = new Map();
    try {
      const poiBehavCol = mongo.collection("poi_behavioral_stats");
      const poiStats = await poiBehavCol.find(
        { place_id: { $in: placeIds } },
        { projection: { place_id: 1, global_poi_ctr: 1 } }
      ).toArray();
      for (const stat of poiStats) {
        poiCtrMap.set(stat.place_id, stat.global_poi_ctr ?? null);
      }
    } catch (poiErr) {
      logger.warn('Could not fetch poi_behavioral_stats', { error: poiErr && poiErr.message });
    }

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
      global_poi_ctr: poiCtrMap.get(String(item.place_id)) ?? null,
    }));

    const doc = {
      rec_id: recId,
      ts: new Date(),
      user_id: String(user_id),
      city: String(city),
      travel_date: String(travel_date),
      plan_id: plan_id ? String(plan_id) : null,
      algo: { name: String(algo), version: "v2" },
      user_features: {
        ...(mlResponse.user_features || {}),
      },
      // ---- Behavioral features from feature_store (null for cold-start users) ----
      behavioral_features: {
        avg_dwell_ms:             behavioralFeatures.avg_dwell_ms,
        avg_card_dwell_ms:        behavioralFeatures.avg_card_dwell_ms,
        avg_modal_dwell_ms:       behavioralFeatures.avg_modal_dwell_ms,
        avg_roadmap_dwell_ms:     behavioralFeatures.avg_roadmap_dwell_ms,
        click_through_rate:       behavioralFeatures.click_through_rate,
        total_clicks:             behavioralFeatures.total_clicks,
        total_impressions:        behavioralFeatures.total_impressions,
        tripbag_retention_rate:   behavioralFeatures.tripbag_retention_rate,
        navigate_count:           behavioralFeatures.navigate_count,
        manual_reorder_count:     behavioralFeatures.manual_reorder_count,
        ai_sort_count:            behavioralFeatures.ai_sort_count,
        avg_session_duration_ms:  behavioralFeatures.avg_session_duration_ms,
        total_sessions:           behavioralFeatures.total_sessions,
        avg_dwell_ms_by_category: behavioralFeatures.avg_dwell_ms_by_category,
        category_interactions:    behavioralFeatures.category_interactions,
        user_ctr_last_week:       behavioralFeatures.user_ctr_last_week,
        last_modal_dwell_ms:      behavioralFeatures.last_modal_dwell_ms,
        user_click_count_session: behavioralFeatures.user_click_count_session,
        user_age:                 userAge,
        hour_sin:                 behavioralFeatures.hour_sin,
        hour_cos:                 behavioralFeatures.hour_cos,
        total_events:             behavioralFeatures.total_events,
        navigate_rate:            behavioralFeatures.navigate_rate,
        planning_intensity_ratio: behavioralFeatures.planning_intensity_ratio,
        user_session_ctr:         behavioralFeatures.user_session_ctr,
      },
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
  // The flag is handled inside getPlaceDetails — it returns null when ENABLE_GOOGLE_API !== 'true'
  if (placeIds.length > 0) {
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
    user_age: userAge,
    city,
    // ML service returns context_used — store under both keys
    context_used: mlResponse.context_used || mlResponse.context || null,
    recommendations: enrichedRecommendations,
  };

  await redis.setex(cacheKey, 5, JSON.stringify(payload));

  return { source: "ml", ...payload };
}
