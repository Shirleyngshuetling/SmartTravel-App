import pool from "../utils/pgClient.js";
import getMongo from "../utils/mongoClient.js";
import logger from '../utils/logger.js';

/**
 * Insert or update a tripbag (wishlist) item for a user.
 * @param {number|string} user_id - User identifier
 * @param {number|string} place_id - Place identifier
 * @param {number|null} user_rating - Optional user rating
 * @returns {Promise<Object>} Result or confirmation message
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

/*
local_events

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