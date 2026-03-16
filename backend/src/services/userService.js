import pool from "../utils/pgClient.js";
import getMongo from "../utils/mongoClient.js";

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
            `SELECT user_id, username, full_name, age, email, signup_date, preferred_city_id, created_at, updated_at, last_login, is_active, profile_image_url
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
        RETURNING user_id, username, full_name, age, email, signup_date, preferred_city_id, created_at, updated_at, last_login, is_active, profile_image_url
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

    //update and insert the user preferences in mongodb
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

    return; //no values to be returned
}