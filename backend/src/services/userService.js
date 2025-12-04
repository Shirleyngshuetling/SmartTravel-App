import pool from "../utils/pgClient.js";
import getMongo from "../utils/mongoClient.js";

/**
 * Fetch user profile from Postgres.
 * @param {number|string} userId - User identifier
 * @returns {Promise<Object>} User profile row
 */
export async function getUserProfile(userId) {
    const client = await pool.connect();
    let res;
    
    try {
        res = await client.query(
            `SELECT user_id, username, full_name, email, signup_date, preferred_city_id, created_at, updated_at, last_login, is_active, profile_image_url
            FROM users
            WHERE user_id = $1` ,
            [userId]
        );
    } finally {
        client.release();
    }

    return res.rows[0];
}

/**
 * Update user profile fields.
 * @param {number|string} userId - User identifier
 * @param {Object} updates - Key/value pairs of fields to update
 * @returns {Promise<Object>} Updated user profile
 */
export async function updateUserProfile(userId, updates) {
    const client = await pool.connect();
    let res;

    const fields = [];
    const values = [];
    let idx = 1;
    
    for (const [key, value] of Object.entries(updates)) {
        fields.push(`${key} = $${idx}`);
        values.push(value);
        idx++;
    }

    values.push(userId);
    
    const query = `
        UPDATE users
        SET ${fields.join(", ")}, updated_at = NOW()
        WHERE user_id = $${idx}
        RETURNING user_id, username, full_name, email, signup_date, preferred_city_id, created_at, updated_at, last_login, is_active, profile_image_url
    `;

    try {
        res = await client.query(query, values);
    } finally {
        client.release();
    }

    return res.rows[0];

}

/**
 * Get a user's wishlist (tripbag) with place details.
 * @param {number|string} userId - User identifier
 * @returns {Promise<Array>} Array of wishlist items
 */
export async function getUserWishlist(userId) {
    const client = await pool.connect();
    let res;
    try {
        res = await client.query(
            `SELECT pi.place_id, pi.city_id, pi.place_name, pi.description, pi.category, pi.address, pi.place_rating, pi.price_range, pi.total_reviews, pi.image_urls, pi.typical_duration_minutes, pi.opening_hours, pi.lat, pi.lon,
                    tbi.added_at, tbi.notes, tbi.user_rating
            FROM tripbag_items tbi
            JOIN places_of_interest pi ON tbi.place_id = pi.place_id
            WHERE tbi.user_id = $1 AND tbi.is_removed = FALSE`,
            [userId]
        );
    } finally {
        client.release();
    }

    return res.rows;
}

/**
 * Store onboarding preferences into the feature store (MongoDB).
 * @param {number|string} userId - User identifier
 * @param {Object} preferences - Onboarding preferences
 * @returns {Promise<void>}
 */
export async function submitOnboardingPreferences(userId, preferences) {
    const mongo = await getMongo();
    const feature_store = mongo.collection("feature_store");
    
    const filter = { user_id: userId };
    const update = {
        $set: {
            type: "user",
            updated_at: new Date(),
            "features.preferred_categories": preferences.preferred_categories || []
        }
    };
    const options = { upsert: true };

    await feature_store.updateOne(filter, update, options); 

    return;
}