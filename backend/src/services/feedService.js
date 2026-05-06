/**
 * @fileoverview Feed Service - Generates personalized recommendation feeds
 * Combines ML predictions with behavioral features from MongoDB and place details from PostgreSQL
 */

import crypto from "crypto";
import getMongo from "../clients/mongoClient.js";
import pool from "../clients/pgClient.js";
import { mlGetRecommended } from "../clients/mlClient.js";
import logger from '../utils/logger.js';

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;

function normalizePageSize(page_size) {
  const parsed = Number(page_size);
  if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_PAGE_SIZE;
  return Math.min(Math.floor(parsed), MAX_PAGE_SIZE);
}

function normalizeExcludeIds(exclude_ids) {
  if (exclude_ids == null) return [];

  const values = Array.isArray(exclude_ids) ? exclude_ids : [exclude_ids];
  const normalizedIds = values
    .flatMap((value) => {
      if (value == null) return [];
      if (typeof value === "string") return value.split(",");
      return [String(value)];
    })
    .map((id) => String(id).trim())
    .filter(Boolean);

  return [...new Set(normalizedIds)];
}

async function getPopularityFallbackRecommendations({ city, exclude_ids, page_size }) {
  const normalizedExcludeIds = normalizeExcludeIds(exclude_ids);
  const limit = normalizePageSize(page_size);

  const fallbackQuery = await pool.query(
    `SELECT poi.place_id,
            poi.popularity_score
       FROM places_of_interest poi
       JOIN cities c ON c.city_id = poi.city_id
      WHERE LOWER(c.city_name) = LOWER($1)
        AND poi.place_id <> ALL($2::text[])
      ORDER BY poi.popularity_score DESC NULLS LAST, poi.place_name ASC
      LIMIT $3`,
    [city, normalizedExcludeIds, limit]
  );

  return fallbackQuery.rows.map((row) => {
    const popularity = row.popularity_score != null ? Number(row.popularity_score) : null;
    return {
      place_id: String(row.place_id),
      prediction: null,
      score: popularity,
      popularity_score: popularity,
    };
  });
}

/**
 * Generates a personalized feed of recommended places for a user.
 * Combines ML predictions with behavioral features, place details, and engagement signals.
 *
 * @param {Object} params - Feed generation parameters
 * @param {number|string} params.user_id - User identifier
 * @param {string} params.city - City name for filtering recommendations
 * @param {string} params.travel_date - Travel date in YYYY-MM-DD format (optional context)
 * @param {string|null} params.plan_id - Optional travel plan ID for plan-specific features
 * @param {string|null} params.exclude_ids - Comma-separated place IDs to exclude from results
 * @param {number} params.page_size - Number of recommendations to return
 *
 * @returns {Promise<Object>} Feed response object containing:
 *   - source: "ml" indicating the results were freshly generated
 *   - recommendations: array of place recommendations with ML scores
 *   - user_features: user demographic and preference data from ML service
 *   - rec_id: unique recommendation batch ID for analytics tracking
 *   - behavioral_features: user's behavioral metrics and preferences
 *   - user_age: resolved user age (from features or ML snapshot)
 *   - enriched_recommendations: recommendations with place details from PostgreSQL
 *
 * @throws {Error} If ML service returns no recommendations
 * @author Shirley Ng Shuet Ling
 */
export async function getRecommendedFeed({ user_id, city, travel_date, travel_end_date, plan_id, exclude_ids, page_size }) {
  const pageLimit = normalizePageSize(page_size);
  let source = "ml";

  // 1. Call ML — treat any ML error as exhausted (404 = city pool empty, etc.)
  let mlResponse;
  try {
    mlResponse = await mlGetRecommended({ user_id, city, travel_date, travel_end_date, plan_id, exclude_ids, limit: pageLimit });
  } catch (mlErr) {
    source = "popularity_fallback";
    const status = mlErr?.response?.status;
    logger.warn('ML service error, falling back to popularity recommendations', {
      status,
      error: mlErr.message,
      city,
      user_id,
    });

    try {
      const fallbackRecommendations = await getPopularityFallbackRecommendations({
        city,
        exclude_ids,
        page_size: pageLimit,
      });
      mlResponse = {
        recommendations: fallbackRecommendations,
        user_features: {},
        context_used: {
          strategy: "popularity_fallback",
          reason: "ml_service_error",
        },
        timestamp: new Date().toISOString(),
      };
    } catch (fallbackErr) {
      logger.error('Popularity fallback query failed after ML error', {
        error: fallbackErr && fallbackErr.message,
        city,
        user_id,
      });
      mlResponse = {
        recommendations: [],
        user_features: {},
        context_used: {
          strategy: "popularity_fallback",
          reason: "fallback_query_failed",
        },
        timestamp: new Date().toISOString(),
      };
    }
  }

  if (!mlResponse.recommendations?.length) {
      if (source === "ml") {
        source = "popularity_fallback";
        logger.warn('ML returned no recommendations, falling back to popularity recommendations', {
          city,
          user_id,
        });

        try {
          const fallbackRecommendations = await getPopularityFallbackRecommendations({
            city,
            exclude_ids,
            page_size: pageLimit,
          });
          mlResponse = {
            recommendations: fallbackRecommendations,
            user_features: mlResponse.user_features || {},
            context_used: {
              strategy: "popularity_fallback",
              reason: "ml_empty_recommendations",
            },
            timestamp: mlResponse.timestamp || new Date().toISOString(),
          };
        } catch (fallbackErr) {
          logger.error('Popularity fallback query failed after ML returned empty recommendations', {
            error: fallbackErr && fallbackErr.message,
            city,
            user_id,
          });
          mlResponse = {
            recommendations: [],
            user_features: mlResponse.user_features || {},
            context_used: {
              strategy: "popularity_fallback",
              reason: "fallback_query_failed",
            },
            timestamp: mlResponse.timestamp || new Date().toISOString(),
          };
        }
      }

      if (!mlResponse.recommendations?.length) {
      return {
        source,
        recommendations: [],
        category_list: [],
      };
      }
    }

  // 3. Generate recommendation ID for tracking
  const recId = `rec_${user_id}_${Date.now()}_${Math.random().toString(36).substring(7)}`;
  const algo = source === "ml" ? "deepfm" : "popularity_fallback";

  // 3.5. Fetch behavioral features from feature_store (null for first-time / cold-start users)
  const mongo = await getMongo();
  let behavioralFeatures = {
    avg_dwell_ms:             null,
    avg_card_dwell_ms:        null,
    avg_modal_dwell_ms:       null,
    avg_roadmap_dwell_ms:     null,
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
    contradiction_scores:     null,
    ctr_7d:                   null,
    last_modal_dwell_ms:      null,
    clicks_last_session:      null,
    user_age:                 null,
    total_events:             null,
    navigate_rate:            null,
    planning_intensity_ratio: null,
    ctr_last_session:         null,
    total_pois_completed:     null,
    avg_completion_ratio:     null,
    total_visit_sessions:     null,
    total_media_pins:         null,
    total_pin_shares:         null,
    has_exported_calendar:    null,
    visit_navigate_click_count: null,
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

    // Prioritise plan-level features when available; fall back to user-level features.
    // When using a plan doc, also carry learned_general_wants / learned_general_weights
    // from the user doc so behavioural preferences are preserved.
    const src = planFeatDoc || userFeatDoc;
    const val  = (key) => src[key] ?? null;
    const num  = (key) => src[key] != null ? Number(src[key]) : null;

    if (userFeatDoc || planFeatDoc) {
      behavioralFeatures = {
        avg_dwell_ms:             val('avg_dwell_ms'),
        avg_card_dwell_ms:        val('avg_card_dwell_ms'),
        avg_modal_dwell_ms:       val('avg_modal_dwell_ms'),
        avg_roadmap_dwell_ms:     val('avg_roadmap_dwell_ms'),
        total_clicks:             num('total_clicks'),
        total_impressions:        num('total_impressions'),
        tripbag_retention_rate:   val('tripbag_retention_rate'),
        navigate_count:           num('navigate_count'),
        manual_reorder_count:     num('manual_reorder_count'),
        ai_sort_count:            num('ai_sort_count'),
        avg_session_duration_ms:  val('avg_session_duration_ms'),
        total_sessions:           num('total_sessions'),
        avg_dwell_ms_by_category: val('avg_dwell_ms_by_category'),
        category_interactions:    val('category_interactions'),
        contradiction_scores:     val('contradiction_scores'),
        ctr_7d:                   val('ctr_7d'),
        last_modal_dwell_ms:      val('last_modal_dwell_ms'),
        clicks_last_session:      num('clicks_last_session'),
        user_age:                 num('user_age'),
        total_events:             num('total_events'),
        navigate_rate:            val('navigate_rate'),
        planning_intensity_ratio: val('planning_intensity_ratio'),
        ctr_last_session:         val('ctr_last_session'),
        total_pois_completed:     num('total_pois_completed'),
        avg_completion_ratio:     val('avg_completion_ratio'),
        total_visit_sessions:     num('total_visit_sessions'),
        total_media_pins:         num('total_media_pins'),
        total_pin_shares:         num('total_pin_shares'),
        has_exported_calendar:    num('has_exported_calendar'),
        visit_navigate_click_count: num('visit_navigate_click_count'),
        // From user doc: general preference signals attached when plan features are in use
        ...(planFeatDoc && {
          learned_general_wants:   userFeatDoc['learned_general_wants']   ?? null,
          learned_general_weights: userFeatDoc['learned_general_weights'] ?? null,
        }),
      };
      logger.debug('Loaded behavioral features from feature_store', { user_id, plan_id, hasUser: !!userFeatDoc, hasPlan: !!planFeatDoc });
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
        `SELECT 
           poi.google_id,
           poi.place_id,
           poi.place_name,
           poi.category,
           poi.popularity_score,
           poi.image_urls,
           ST_Y(poi.geom::geometry) AS lat,
           ST_X(poi.geom::geometry) AS lon,
           COALESCE(tags_agg.tags, ARRAY[]::text[]) AS tags,
           COALESCE(cuisines_agg.cuisine, ARRAY[]::text[]) AS cuisine
         FROM places_of_interest poi
         LEFT JOIN LATERAL (
           SELECT array_agg(pt.tag_name ORDER BY pt.tag_name) AS tags
           FROM poi_tags pt
           WHERE pt.place_id = poi.place_id
         ) tags_agg ON TRUE
         LEFT JOIN LATERAL (
           SELECT array_agg(pc.cuisine_name ORDER BY pc.cuisine_name) AS cuisine
           FROM poi_cuisines pc
           WHERE pc.place_id = poi.place_id
         ) cuisines_agg ON TRUE
         WHERE poi.place_id::text = ANY($1::text[])`,
        [placeIds.map(id => String(id))]
      );

      // Create a map of place details
      const placeDetailsMap = new Map(
        placesQuery.rows.map(p => [String(p.place_id), p])
      );

      // Merge ML predictions with place details from PostgreSQL
      enrichedRecommendations = mlResponse.recommendations.map(item => ({
        ...item,
        ...(placeDetailsMap.get(String(item.place_id)) || {})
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
    const items = enrichedRecommendations.map((item, idx) => {
      return {
      place_id: String(item.place_id || ""),
      rank: idx + 1,
      prediction: item.prediction != null ? Number(item.prediction) : (item.score != null ? Number(item.score) : null),
      poi_name: String(item.place_name || "Unknown"),
      poi_category: String(item.category || "unknown"),
      poi_city: String(city),
      poi_tags: (item.tags || []).join("|"),
      poi_cuisines: (item.cuisines || []).join('|'),
      poi_popularity_score: Number(item.popularity_score || 0.5),
      tag_match_ratio: Number(item.tag_match_ratio || 0),
      weighted_match_score: Number(item.weighted_match_score || 0),
      global_poi_ctr: poiCtrMap.get(String(item.place_id)) ?? null,
      };
    });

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
        contradiction_scores:     behavioralFeatures.contradiction_scores,
        ctr_7d:                   behavioralFeatures.ctr_7d,
        last_modal_dwell_ms:      behavioralFeatures.last_modal_dwell_ms,
        clicks_last_session:      behavioralFeatures.clicks_last_session,
        user_age:                 userAge,
        total_events:             behavioralFeatures.total_events,
        navigate_rate:            behavioralFeatures.navigate_rate,
        planning_intensity_ratio: behavioralFeatures.planning_intensity_ratio,
        ctr_last_session:         behavioralFeatures.ctr_last_session,
        total_pois_completed:     behavioralFeatures.total_pois_completed,
        avg_completion_ratio:     behavioralFeatures.avg_completion_ratio,
        total_visit_sessions:     behavioralFeatures.total_visit_sessions,
        total_media_pins:         behavioralFeatures.total_media_pins,
        total_pin_shares:         behavioralFeatures.total_pin_shares,
        has_exported_calendar:    behavioralFeatures.has_exported_calendar,
        visit_navigate_click_count: behavioralFeatures.visit_navigate_click_count,
      },
      context: mlResponse.context_used || mlResponse.context || {},
      items,
    };

    // Log document preparation details
    logger.info('recommendation_logs document ready for insert', {
      rec_id: doc.rec_id,
      user_id: doc.user_id,
      city: doc.city,
      travel_date: doc.travel_date,
      algo: doc.algo?.name,
      items_count: doc.items.length,
      has_user_features: typeof doc.user_features === 'object',
      has_behavioral_features: typeof doc.behavioral_features === 'object',
      has_context: typeof doc.context === 'object',
    });

    if (doc.items.length > 0) {
      logger.info('First recommendation item:', {
        place_id: doc.items[0].place_id,
        rank: doc.items[0].rank,
        prediction: doc.items[0].prediction,
        poi_name: doc.items[0].poi_name,
      });
    }

    await logs.insertOne(doc);
    logger.info('Successfully inserted recommendation_logs', { rec_id: recId, items_count: doc.items.length });
  } catch (err) {
    logger.error('FAILED to insert recommendation_logs', {
      rec_id: recId,
      error: err && err.message,
      stack: err && err.stack,
      errorCode: err && err.code,
      errorDetails: err && err.details
    });
    console.error('recommendation_logs insert failed:', err.message);
    throw err;  // Re-throw so calling code knows it failed
  }

  const payload = {
    rec_id: recId,
    timestamp: mlResponse.timestamp,
    user: user_id,
    user_age: userAge,
    city,
    context_used: mlResponse.context_used || mlResponse.context || null,
    recommendations: enrichedRecommendations,
  };

  return {
    source,
    ...payload,
  };
}
