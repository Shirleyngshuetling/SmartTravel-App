import pool from "../utils/pgClient.js";
import getMongo from "../utils/mongoClient.js";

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

/*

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