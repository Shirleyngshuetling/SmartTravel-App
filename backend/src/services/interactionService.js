import pool from "../utils/pgClient.js";
import getMongo from "../utils/mongoClient.js";
import logger from '../utils/logger.js';

/**
 * Insert or update a tripbag (wishlist) item for a user.
 * @param {number|string} user_id - User identifier
 * @param {number|string} place_id - Place identifier
 * @param {number|null} user_rating - Optional user rating
 * @returns {Promise<Object>} Result or confirmation message
 * @author - Ethan Williamson (logic and docs)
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
 * Mark a tripbag item as removed for a user.
 * @param {number|string} user_id - User identifier
 * @param {number|string} place_id - Place identifier
 * @returns {Promise<Object>} Result or confirmation message
 * @author - Ethan Williamson (logic and docs)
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

        // get travel date from postgres
        // get weather from postgres
        // get events from postgres
        // get rank
        // get algo

        const client = await pool.connect();
        let travel_date;
        let weather;
        let rank;
        let algo;
        let events;
        
        try {
            const recRes = await client.query(
                `SELECT travel_date, algorithm
                 FROM recommendations
                 WHERE rec_id = $1`,
                [rec_id]
            );

            if (recRes.rows.length > 0) {
                travel_date = recRes.rows[0].travel_date;
                algo = recRes.rows[0].algorithm;
            }

            const weatherRes = await client.query(
                `SELECT w.condition, w.temp
                 FROM weather_context w
                 JOIN recommendations r ON w.city_id = r.city_id AND w.date = r.travel_date
                 WHERE r.rec_id = $1
                 LIMIT 1`,
                [rec_id]
            );

            if (weatherRes.rows.length > 0) {
                weather = {
                    condition: weatherRes.rows[0].condition,
                    temp: weatherRes.rows[0].temp
                };
            }

            const rankRes = await client.query(
                `SELECT rank
                 FROM recommendation_places
                 WHERE rec_id = $1 AND place_id = $2
                 LIMIT 1`,
                [rec_id, entity_id]
            );

            if (rankRes.rows.length > 0) {
                rank = rankRes.rows[0].rank;
            }

            // TODO: Fetch events if needed

            const eventRes = await client.query(
                `SELECT le.event_id, le.rank
                 FROM local_events le
                 WHERE le.city_id = $1 AND $2 BETWEEN le.start_date AND le.end_date
                 ORDER BY le.rank DESC
                 LIMIT 5`,
                [city_id, travel_date]
            );

            if (eventRes.rows.length > 0) {
                events = eventRes.rows.map(row => ({
                    event_id: row.event_id,
                    rank: row.rank
                }));
            } else {
                events = [];
            }


        } finally {
            client.release();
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
// Matches the JSON schema defined in init_mongo.js (17 event types).
// ---------------------------------------------------------------------------

const VALID_EVENTS = new Set([
    'card_impression', 'card_dwell', 'card_click', 'modal_dwell',
    'marker_click', 'tripbag_add', 'tripbag_remove', 'filter_click', 'scroll_depth',
    'navigate_click', 'arrange_click', 'itinerary_add', 'itinerary_remove',
    'ai_sort_used', 'manual_reorder', 'roadmap_dwell', 'feedback_submitted',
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
            doc.entity.poi_cuisines = String(raw.entity.poi_cuisines);
        }
        if (raw.entity.poi_popularity != null) {
            doc.entity.poi_popularity = Number(raw.entity.poi_popularity);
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
    }

    // metrics (optional, varies by event type)
    if (raw.metrics) {
        doc.metrics = {};
        if (raw.metrics.dwell_ms != null)      doc.metrics.dwell_ms      = Math.floor(raw.metrics.dwell_ms);
        if (raw.metrics.milestone != null)     doc.metrics.milestone     = Number(raw.metrics.milestone);
        if (raw.metrics.filter_from != null)   doc.metrics.filter_from   = raw.metrics.filter_from;
        if (raw.metrics.filter_to != null)     doc.metrics.filter_to     = raw.metrics.filter_to;
        if (raw.metrics.rating != null)        doc.metrics.rating        = Number(raw.metrics.rating);
        if (raw.metrics.rating_type != null)   doc.metrics.rating_type   = String(raw.metrics.rating_type);
        if (raw.metrics.day_index != null)     doc.metrics.day_index     = Math.floor(raw.metrics.day_index);
        if (raw.metrics.from_index != null)    doc.metrics.from_index    = Math.floor(raw.metrics.from_index);
        if (raw.metrics.to_index != null)      doc.metrics.to_index      = Math.floor(raw.metrics.to_index);
        if (raw.metrics.place_ids != null)     doc.metrics.place_ids     = raw.metrics.place_ids;
        if (raw.metrics.sort_mode != null)     doc.metrics.sort_mode     = String(raw.metrics.sort_mode);
        if (raw.metrics.origin_id != null)     doc.metrics.origin_id     = String(raw.metrics.origin_id);
        if (raw.metrics.destination_id != null) doc.metrics.destination_id = String(raw.metrics.destination_id);
        if (raw.metrics.feedback_tags != null) doc.metrics.feedback_tags = raw.metrics.feedback_tags;
    }

    // device (optional)
    if (raw.device) {
        doc.device = {
            platform: raw.device.platform || '',
            model:    raw.device.model    || '',
            screen:   raw.device.screen   || {},
        };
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
};