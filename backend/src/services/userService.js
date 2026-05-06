import pool from "../clients/pgClient.js";
import getMongo from "../clients/mongoClient.js";

/**
 * Fetch user profile from Postgres.
 * @param {number|string} userId - User identifier
 * @returns {Promise<Object>} User profile row
 * @author - Ethan Williamson (logic) and Elizabeth Hickmott (docs)
 */
export async function getUserProfile(userId) {
    const client = await pool.connect();
    let res;
    
    try {
        //Query the user by their ID
        res = await client.query(
            `SELECT user_id, username, full_name, age, email,
                    preferred_language, preferred_distance_unit, preferred_temperature_unit, preferred_currency,
                    created_at, updated_at, last_login, is_active
            FROM users
            WHERE user_id = $1` ,
            [userId]
        );
    } finally {
        client.release(); //Releases the client
    }

    return res.rows[0]; //Returns the single user row
}

/**
 * Update user profile fields.
 * @param {number|string} userId - User identifier
 * @param {Object} updates - Key/value pairs of fields to update
 * @returns {Promise<Object>} Updated user profile
 * @author - Ethan Williamson (logic) and Elizabeth Hickmott (docs)
 */
export async function updateUserProfile(userId, updates) {
    const client = await pool.connect();
    let res;

    const fields = [];
    const values = [];
    let idx = 1;

    //Builds the parameter values
    for (const [key, value] of Object.entries(updates)) {
        fields.push(`${key} = $${idx}`);
        values.push(value);
        idx++;
    }

    values.push(userId); //Adds userId for the WHERE clauses
    
    const query = `
        UPDATE users
        SET ${fields.join(", ")}, updated_at = NOW()
        WHERE user_id = $${idx}
        RETURNING user_id, username, full_name, age, email,
                 preferred_language, preferred_distance_unit, preferred_temperature_unit, preferred_currency,
                 created_at, updated_at, last_login, is_active
    `;

    try {
        res = await client.query(query, values);
    } finally {
        client.release();
    }

    return res.rows[0]; //returns the updated user row

}

/**
 * Get a user's wishlist (tripbag) with place details.
 * @param {number|string} userId - User identifier
 * @returns {Promise<Array>} Array of wishlist items
 * @author - Ethan Williamson (logic) and Elizabeth Hickmott (docs)
 */
export async function getUserWishlist(userId) {
    const client = await pool.connect();
    let res;
    try {
        //Joins the tripbag_items with places_of_interest for enriched details
        res = await client.query(
            `SELECT
                tbi.tripbag_id,
                tbi.user_id,
                tbi.place_id,
                tbi.added_at,
                pi.place_name,
                pi.city_id,
                pi.category,
                pi.image_urls,
                ST_Y(pi.geom::geometry) AS lat,
                ST_X(pi.geom::geometry) AS lon,
                pi.popularity_score,
                COALESCE(tags_agg.tags, ARRAY[]::text[]) AS tags,
                COALESCE(cuisines_agg.cuisine, ARRAY[]::text[]) AS cuisine
            FROM tripbag_items tbi
            JOIN places_of_interest pi ON tbi.place_id = pi.place_id
            LEFT JOIN LATERAL (
                SELECT array_agg(pt.tag_name ORDER BY pt.tag_name) AS tags
                FROM poi_tags pt
                WHERE pt.place_id = pi.place_id
            ) tags_agg ON TRUE
            LEFT JOIN LATERAL (
                SELECT array_agg(pc.cuisine_name ORDER BY pc.cuisine_name) AS cuisine
                FROM poi_cuisines pc
                WHERE pc.place_id = pi.place_id
            ) cuisines_agg ON TRUE
            WHERE tbi.user_id = $1
            ORDER BY tbi.added_at DESC`,
            [userId]
        );
    } finally {
        client.release();
    }

    return res.rows; //returns an array of wishlist items
}

/**
 * Store onboarding preferences into the feature store (MongoDB).
 * @param {number|string} userId - User identifier
 * @param {Object} preferences - Onboarding preferences
 * @returns {Promise<void>}
 * @author - Ethan Williamson (logic) and Elizabeth Hickmott (docs)
 */
export async function submitOnboardingPreferences(userId, preferences) {
    const mongo = await getMongo();
    const feature_store = mongo.collection("feature_store");

    const categories = Array.isArray(preferences?.preferred_categories)
        ? preferences.preferred_categories
        : [];

    // Schema (init_mongo.js) requires type ∈ {user_features, plan_features},
    // string user_id, and stores categories as pipe-separated learned_general_wants
    // with matching learned_general_weights.
    const filter = { type: "user_features", user_id: String(userId), plan_id: null };
    const update = {
        $set: {
            type: "user_features",
            user_id: String(userId),
            plan_id: null,
            updated_at: new Date(),
            learned_general_wants: categories.join("|"),
            learned_general_weights: categories.map(() => "1.0").join("|"),
        },
    };
    const options = { upsert: true };

    await feature_store.updateOne(filter, update, options);

    return; //no values to be returned
}

/**
 * Compiles all user data from PostgreSQL and MongoDB for GDPR export.
 * Excludes base64 image/photo data to keep file size reasonable.
 * @param {string} userId - User identifier
 * @returns {Promise<Object>} All user data
 */
export async function exportUserData(userId) {
    const client = await pool.connect();
    try {
        const [profile, tripbag, plans, days, entries, interactions, pins, searches, image] = await Promise.all([
            client.query(`SELECT user_id, username, full_name, age, email, preferred_language, preferred_distance_unit, preferred_temperature_unit, preferred_currency, created_at, updated_at, last_login, is_active FROM users WHERE user_id = $1`, [userId]),
            client.query(`SELECT * FROM tripbag_items WHERE user_id = $1`, [userId]),
            client.query(
                `SELECT
                    tp.*,
                    COALESCE(tp_prefs.selected_preferences, ARRAY[]::text[]) AS selected_preferences
                 FROM travel_plans tp
                 LEFT JOIN LATERAL (
                    SELECT
                        array_agg(tpp.preference_key ORDER BY tpp.preference_key) AS selected_preferences
                    FROM travel_plan_preferences tpp
                    WHERE tpp.plan_id = tp.plan_id
                 ) tp_prefs ON TRUE
                 WHERE tp.user_id = $1`,
                [userId]
            ),
            client.query(`SELECT * FROM trip_days WHERE plan_id IN (SELECT plan_id FROM travel_plans WHERE user_id = $1)`, [userId]),
            client.query(`SELECT schedule_id, day_id, place_id, sequence_order, notes, is_completed, created_at, updated_at FROM schedule_entries WHERE day_id IN (SELECT day_id FROM trip_days WHERE plan_id IN (SELECT plan_id FROM travel_plans WHERE user_id = $1))`, [userId]),
            client.query(`SELECT * FROM user_place_interactions WHERE user_id = $1`, [userId]),
            client.query(`SELECT pin_id, plan_id, day_index, place_id, mood, note, ST_Y(geom::geometry) AS lat, ST_X(geom::geometry) AS lon, created_at FROM media_pins WHERE plan_id IN (SELECT plan_id FROM travel_plans WHERE user_id = $1)`, [userId]),
            client.query(`SELECT * FROM search_history WHERE user_id = $1`, [userId]),
            client.query(`SELECT user_id, updated_at FROM profile_images WHERE user_id = $1::TEXT`, [userId]),
        ]);
        const mongo = await getMongo();
        const featureData = await mongo.collection('feature_store').findOne({ user_id: userId });
        return {
            exportDate: new Date().toISOString(),
            profile: profile.rows[0],
            tripbag: tripbag.rows,
            travelPlans: plans.rows,
            tripDays: days.rows,
            scheduleEntries: entries.rows,
            placeInteractions: interactions.rows,
            mediaPins: pins.rows,
            searchHistory: searches.rows,
            profileImageMeta: image.rows[0] || null,
            featureStore: featureData || {},
        };
    } finally {
        client.release();
    }
}

/**
 * Deletes all user data from PostgreSQL and MongoDB.
 * Uses an explicit ordered transaction for a clear audit trail.
 * @param {string} userId - User identifier
 * @returns {Promise<void>}
 */
export async function deleteUserAccount(userId) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query(`DELETE FROM media_pins WHERE plan_id IN (SELECT plan_id FROM travel_plans WHERE user_id = $1)`, [userId]);
        await client.query(`DELETE FROM schedule_entries WHERE day_id IN (SELECT day_id FROM trip_days WHERE plan_id IN (SELECT plan_id FROM travel_plans WHERE user_id = $1))`, [userId]);
        await client.query(`DELETE FROM trip_days WHERE plan_id IN (SELECT plan_id FROM travel_plans WHERE user_id = $1)`, [userId]);
        await client.query(`DELETE FROM travel_plans WHERE user_id = $1`, [userId]);
        await client.query(`DELETE FROM tripbag_items WHERE user_id = $1`, [userId]);
        await client.query(`DELETE FROM user_place_interactions WHERE user_id = $1`, [userId]);
        await client.query(`DELETE FROM search_history WHERE user_id = $1`, [userId]);
        await client.query(`DELETE FROM profile_images WHERE user_id = $1::TEXT`, [userId]);
        await client.query(`DELETE FROM users WHERE user_id = $1`, [userId]);
        await client.query('COMMIT');
    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
    }
    // MongoDB: best-effort after PG commit — log warning if it fails
    try {
        const mongo = await getMongo();
        await mongo.collection('feature_store').deleteOne({ user_id: userId });
    } catch (err) {
        console.error('MongoDB cleanup failed for deleted user:', userId, err);
    }
}