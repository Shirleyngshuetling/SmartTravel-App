import pool from "../clients/pgClient.js";
import getMongo from "../clients/mongoClient.js";
import logger from '../utils/logger.js';
import { mlTriggerAggregation } from '../clients/mlClient.js';
import { Double } from 'mongodb';

// Hard-intent events that warrant immediate feature re-aggregation for ML model
const HARD_INTENT_EVENTS = new Set([
  'tripbag_add',
  'schedule_navigate_click',
  'itinerary_add',
  'feedback_submitted',
  'modal_dwell',
]);

/**
 * Inserts or updates a tripbag (wishlist) item for a user.
 * @param {number|string} user_id - User identifier
 * @param {number|string} place_id - Place identifier
 * @param {number|null} user_rating - Optional user rating (1-5 scale)
 * @returns {Promise<Object>} Confirmation message
 * @author Ethan Williamson
 */
export const addToWishlist = async (user_id, place_id, user_rating) => {
    const client = await pool.connect();
    let res;

    try {
        res = await client.query(
            `INSERT INTO tripbag_items
            (user_id, place_id, added_at, user_rating, is_removed, removed_at)
            VALUES ($1, $2, NOW(), $3, $4, FALSE, NULL)
            ON CONFLICT (user_id, place_id) DO UPDATE 
            SET is_removed = FALSE, removed_at = NULL, user_rating = EXCLUDED.user_rating, added_at = NOW()
            RETURNING *`,
            [user_id, place_id, user_rating]
        );
    } finally {
        client.release();
    }

    return { message: "Place added to wishlist" };

}

/**
 * Marks a tripbag item as removed for a user (soft delete).
 * @param {number|string} user_id - User identifier
 * @param {number|string} place_id - Place identifier
 * @returns {Promise<Object>} Confirmation message
 * @author Ethan Williamson
 */
export const removeFromWishlist = async (user_id, place_id) => {
    const client = await pool.connect();
    let res;
    
    try {
        res = await client.query(
            `UPDATE tripbag_items
            SET is_removed = TRUE, removed_at = NOW()
            WHERE user_id = $1 AND place_id = $2
            RETURNING *`,
            [user_id, place_id]
        );
    } finally {
        client.release();
    }

    return { message: "Place removed from wishlist" };
}

/* mongodb

{
  "_id": "user:123",
  "type": "user",
  "user_id": 123,
  "updated_at": { "$date": "2025-11-08T10:20:00Z" },
  "features": {
    "avg_click_rate": 0.27,
    "preferred_categories": ["nature", "art"], // on boarding here
    "time_decay_click_hist": { "museum": 5.2, "beach": 3.1 },
    "recency_days_since_last_trip": 42
  }
}

*/

/**
 * Record a user interaction (view/click) and related context into MongoDB.
 * @param {string|number} rec_id - Recommendation batch id
 * @param {string|number} user_id - User identifier
 * @param {string} session_id - Session identifier
 * @param {string} event - Event type (e.g., "view", "click")
 * @param {string} entity_type - Entity type (e.g., "destination")
 * @param {string|number} entity_id - Entity identifier
 * @param {string|number} city_id - City identifier
 * @param {Object} metrics - Engagement metrics (e.g., dwell time)
 * @param {Object} device - Device information
 * @param {Object} ab - A/B test metadata
 * @param {string} surface - UI surface where event occurred
 * @returns {Promise<void>} Resolves when recorded (errors are logged)
 * @author - Ethan Williamson (logic and docs)
 */
export const recordViewDetails = async (rec_id, user_id, session_id, event, entity_type, entity_id, city_id, metrics, device, ab, surface) => {
    try {
        const mongo = await getMongo();
        const interactions = mongo.collection("user_interactions");

        // Get recommendation details from MongoDB
        let travel_date;
        let weather;
        let rank;
        let algo;
        let events = [];
        
        // Query recommendation_logs from MongoDB
        const recommendation_logs = mongo.collection("recommendation_logs");
        const recLog = await recommendation_logs.findOne({ rec_id });

        if (recLog) {
            travel_date = recLog.travel_date;
            algo = recLog.algo?.name || recLog.algo;
            
            // Extract weather from context
            if (recLog.context) {
                weather = {
                    condition: recLog.context.weather_condition,
                    temp: recLog.context.temperature
                };
            }

            // Find rank by looking up the place in items array
            if (recLog.items && Array.isArray(recLog.items)) {
                const item = recLog.items.find(i => i.place_id === entity_id);
                if (item) {
                    rank = item.rank;
                }
            }

            // Extract events from context if available
            if (recLog.context && recLog.context.event_count) {
                events = [{
                    event_count: recLog.context.event_count,
                    event_rank: recLog.context.event_rank
                }];
            }
        } else {
            logger.warn(`Recommendation log not found for rec_id: ${rec_id}`);
        }

        await interactions.insertOne({
            rec_id,
            ts: new Date(),
            user_id,
            session_id,
            event,
            entity_type,
            entity_id,
            city_id,
            context: {
                travel_date,
                weather,
                surface,
                rank,
                algo,
                events
            },
            metrics,
            device,
            ab
        });

    } catch (err) {
        logger.error('Mongo insert error', { error: err && err.message, stack: err && err.stack });
    }

    // update mongodb feature store: avg_click_rate

    try {
        const featuresCol = mongo.collection("user_features");
        const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000); // last 30 days

        const agg = await interactions.aggregate([ // check for all previous dwell time events and see if they are clicks
            { $match: { user_id, ts: { $gte: since } } },
            {
                $group: {
                    _id: null,
                    total: { $sum: 1 },
                    clicks: { $sum: { $cond: [{ $eq: ["$event", "click"] }, 1, 0] } }
                }
            }
        ]).toArray();

        const total = (agg[0] && agg[0].total) || 0;
        const clicks = (agg[0] && agg[0].clicks) || 0;
        const avg_click_rate = total > 0 ? clicks / total : 0;

        await featuresCol.updateOne(
            { user_id },
            {
                $set: {
                    type: "user",
                    user_id,
                    updated_at: new Date(),
                    "features.avg_click_rate": avg_click_rate
                }
            },
            { upsert: true }
        );
    } catch (err) {
        logger.error('Feature update error', { error: err && err.message, stack: err && err.stack });
    }
}

// ---------------------------------------------------------------------------
// User behaviour events → MongoDB `user_events` collection
// Matches the JSON schema defined in init_mongo.js (24 event types).
// ---------------------------------------------------------------------------

const VALID_EVENTS = new Set([
    'card_impression', 'card_dwell', 'card_click', 'modal_dwell',
    'marker_click', 'tripbag_add', 'tripbag_remove', 'filter_click', 'scroll_depth',
    'schedule_navigate_click', 'arrange_click', 'itinerary_add', 'itinerary_remove',
    'ai_sort_used', 'manual_reorder', 'roadmap_dwell', 'feedback_submitted',
    'visit_day_complete', 'visit_day_end_early', 'poi_completed', 'media_pin_drop',
    'media_pin_share', 'visit_navigate_click', 'calendar_export',
    'trip_ended', 'plan_reopened',
]);

/**
 * Insert a single user-behaviour event into the `user_events` collection.
 * Performs lightweight type coercion so the document satisfies the MongoDB
 * JSON-schema validator (ts → Date, rank / dwell_ms → int, etc.).
 *
 * @param {Object} raw - The event document sent by the frontend AnalyticsService
 * @returns {Promise<void>}
 */
export const recordUserEvent = async (raw) => {
    const toFiniteNumber = (value) => {
        const n = Number(value);
        return Number.isFinite(n) ? n : null;
    };

    const toBsonDouble = (value) => {
        const n = Number(value);
        return Number.isFinite(n) ? new Double(n) : null;
    };

    const toFiniteInt = (value) => {
        const n = Number(value);
        return Number.isFinite(n) ? Math.floor(n) : null;
    };

    const normalizeStringArray = (value) => {
        if (!Array.isArray(value)) return null;
        return value.map((v) => String(v).trim()).filter(Boolean);
    };

    // --- Validate required top-level fields ---
    if (!raw.user_id || !raw.session_id || !raw.event || !raw.page) {
        throw new Error('Missing required fields: user_id, session_id, event, page');
    }
    if (!VALID_EVENTS.has(raw.event)) {
        throw new Error(`Invalid event type: ${raw.event}`);
    }

    // --- Type coercion to match bsonType constraints in init_mongo.js ---
    const doc = {
        ts: new Date(raw.ts || Date.now()),
        user_id: String(raw.user_id),
        session_id: String(raw.session_id),
        plan_id: raw.plan_id ? String(raw.plan_id) : null,  // null when exploring without a plan
        event: raw.event,
        page: raw.page,
    };

    // entity (optional)
    if (raw.entity) {
        doc.entity = {
            type:     raw.entity.type     || '',
            id:       String(raw.entity.id || ''),
            name:     raw.entity.name     || '',
            category: raw.entity.category || '',
        };
        // POI features for direct model alignment (per init_mongo.js schema)
        if (raw.entity.poi_tags != null) {
            doc.entity.poi_tags = String(raw.entity.poi_tags);
        }
        if (raw.entity.poi_cuisines != null) {
            doc.entity.poi_cuisines = Array.isArray(raw.entity.poi_cuisines)
                ? raw.entity.poi_cuisines.map(c => String(c).trim()).filter(Boolean).join('|')
                : String(raw.entity.poi_cuisines);
        }
        if (raw.entity.poi_popularity != null) {
            // Use BSON Double explicitly: the driver encodes integer JS numbers as Int32
            // but the schema requires a numeric (double) type.
            doc.entity.poi_popularity = new Double(Number(raw.entity.poi_popularity));
        }
        if (raw.entity.poi_city != null) {
            doc.entity.poi_city = String(raw.entity.poi_city);
        }
    }

    // ui (optional)
    if (raw.ui) {
        doc.ui = {};
        if (raw.ui.surface) {
            doc.ui.surface = raw.ui.surface;
        }
        if (Number.isFinite(raw.ui.rank)) {
            doc.ui.rank = Math.floor(raw.ui.rank);
        }
        if (Number.isFinite(raw.ui.scroll_depth)) {
            doc.ui.scroll_depth = Number(raw.ui.scroll_depth); // ensure double
        }
        if (raw.ui.card_visible_pct != null) {
            doc.ui.card_visible_pct = parseFloat(raw.ui.card_visible_pct); // ensure double (parseFloat avoids int32 serialization)
        }
        if (raw.ui.rec_id) {
            doc.ui.rec_id = String(raw.ui.rec_id);
        }
    }

    // metrics (optional, varies by event type)
    if (raw.metrics && typeof raw.metrics === 'object' && !Array.isArray(raw.metrics)) {
        // Preserve known and future metric keys, then coerce typed fields.
        doc.metrics = { ...raw.metrics };

        const intMetricKeys = [
            'dwell_ms',
            'day_index',
            'from_index',
            'to_index',
            'depth_px',
            'content_height_px',
            'total_count',
            'elapsed_ms',
            'completed_count',
            'elapsed_since_visit_start_ms',
            'pin_count',
            'num_events_exported',
            'num_days',
            'visit_session_number',
            'total_pois',
            'completed_pois',
            'total_days',
            'days_completed_fully',
            'days_ended_early',
        ];
        intMetricKeys.forEach((key) => {
            if (doc.metrics[key] == null) return;
            const value = toFiniteInt(doc.metrics[key]);
            if (value == null) delete doc.metrics[key];
            else doc.metrics[key] = value;
        });

        const numberMetricKeys = ['rating', 'completion_ratio'];
        numberMetricKeys.forEach((key) => {
            if (doc.metrics[key] == null) return;
            const value = toFiniteNumber(doc.metrics[key]);
            if (value == null) delete doc.metrics[key];
            else doc.metrics[key] = value;
        });

        // milestone is schema-typed as double only
        if (doc.metrics.milestone != null) {
            const value = toBsonDouble(doc.metrics.milestone);
            if (value == null) delete doc.metrics.milestone;
            else doc.metrics.milestone = value;
        }

        const stringMetricKeys = [
            'filter_from',
            'filter_to',
            'rating_type',
            'sort_mode',
            'origin_id',
            'destination_id',
            'mood',
        ];
        stringMetricKeys.forEach((key) => {
            if (doc.metrics[key] != null) doc.metrics[key] = String(doc.metrics[key]);
        });

        const boolMetricKeys = ['followed_by_click', 'was_dwell_prompted', 'has_note', 'has_photo'];
        boolMetricKeys.forEach((key) => {
            if (doc.metrics[key] != null) doc.metrics[key] = !!doc.metrics[key];
        });

        const arrayMetricKeys = ['place_ids', 'feedback_tags', 'completed_place_ids', 'skipped_place_ids'];
        arrayMetricKeys.forEach((key) => {
            if (doc.metrics[key] == null) return;
            const value = normalizeStringArray(doc.metrics[key]);
            if (!value) delete doc.metrics[key];
            else doc.metrics[key] = value;
        });
    }

    // device (optional)
    if (raw.device) {
        doc.device = {
            platform: raw.device.platform || '',
            model:    raw.device.model    || '',
            screen:   raw.device.screen   || {},
        };
    }

    // --- Attach destination context ---
    // Primary: context stamped directly on the event by AnalyticsService
    // (always present when the event was fired during a recommendation session).
    // Fallback: look up recommendation_logs by ui.rec_id.
    if (raw.context && typeof raw.context === 'object') {
        doc.context = {
            weather_condition: raw.context.weather_condition || null,
            temperature:       toBsonDouble(raw.context.temperature),
            season:            raw.context.season            || null,
            time_of_day:       raw.context.time_of_day       || null,
            hour:              typeof raw.context.hour === 'number' ? Math.floor(raw.context.hour) : null,
            event_count:       typeof raw.context.event_count === 'number' ? raw.context.event_count : null,
            event_rank:        typeof raw.context.event_rank  === 'number' ? parseFloat(raw.context.event_rank)  : null,
        };
    } else {
        // Fallback: back-fill from recommendation_logs via rec_id
        const recId = raw.ui?.rec_id;
        if (recId) {
            try {
                const mongo = await getMongo();
                const recLog = await mongo.collection('recommendation_logs').findOne(
                    { rec_id: recId },
                    { projection: { context: 1 } }
                );
                logger.info('[context-backfill] fallback lookup', {
                    rec_id: recId,
                    found: !!recLog,
                    has_context: !!(recLog?.context),
                });
                if (recLog?.context) {
                    doc.context = {
                        weather_condition: recLog.context.weather_condition  || null,
                        temperature:       toBsonDouble(recLog.context.temperature),
                        season:            recLog.context.season             || null,
                        time_of_day:       recLog.context.time_of_day        || null,
                        hour:              typeof recLog.context.hour === 'number' ? Math.floor(recLog.context.hour) : null,
                        event_count:       typeof recLog.context.event_count === 'number' ? recLog.context.event_count : null,
                        event_rank:        typeof recLog.context.event_rank  === 'number' ? parseFloat(recLog.context.event_rank)  : null,
                    };
                }
            } catch (ctxErr) {
                logger.warn('Could not back-fill context from recommendation_logs', { rec_id: recId, error: ctxErr && ctxErr.message });
            }
        }
    }

    // --- Insert into MongoDB ---
    try {
        const mongo = await getMongo();
        const col = mongo.collection('user_events');
        await col.insertOne(doc);
    } catch (err) {
        logger.error('user_events insert error', { error: err && err.message, doc: JSON.stringify(doc), stack: err && err.stack });
        throw err;
    }

    // --- Trigger feature re-aggregation for hard-intent events (fire-and-forget) ---
    if (HARD_INTENT_EVENTS.has(raw.event)) {
        mlTriggerAggregation({ user_id: raw.user_id }).catch(err =>
            logger.warn('Feature aggregation trigger failed', {
                event: raw.event,
                user_id: raw.user_id,
                error: err && err.message,
            })
        );
    }
};