import pool from "../utils/pgClient.js";
import getMongo from "../utils/mongoClient.js";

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

export async function registerUser(username, password, full_name, email) {
    const client = await pool.connect();
    let res;

    try {
        res = await client.query(
            'INSERT INTO users (username, full_name, password_hash, email, signup_date, is_active, created_at, updated_at) VALUES ($1, $2, $3, $4, NOW(), TRUE, NOW(), NOW()) RETURNING user_id, username',
            [username, full_name, password, email]
        );
    } catch (err) {
        if (err.code === '23505') { // unique_violation
            return null;
        }
        throw err;
    } finally {
        client.release();
    }

    // also add to mongo db feature store

    const mongoClient = getMongo();
    const db = mongoClient.db("feature_store");
    const usersCollection = db.collection("users");
    
    await usersCollection.insertOne({
        _id: `user:${res.rows[0].user_id}`,
        type: "user",
        user_id: res.rows[0].user_id,
        updated_at: new Date(),
        features: {
            avg_click_rate: 0.0,
            preferred_categories: [],
            time_decay_click_hist: {},
            recency_days_since_last_trip: null
        }
    });

    return res.rows[0];
}

export async function loginUser(username, password) {
    // Detect SQL injection attempts
    const suspicious = /['";]/;
    if (suspicious.test(username) || suspicious.test(password)) {
        const err = new Error("Invalid input detected.");
        err.status = 400; // indicates a bad request
        throw err;        // will be caught in controller
    }

    const client = await pool.connect();
    let res;

    try {
        res = await client.query(
            `SELECT user_id, username
             FROM users
             WHERE username = $1 AND password = $2 AND is_active = TRUE`,
            [username, password]
        );
    } finally {
        client.release();
    }

    if (res.rows.length === 0) {
        return null;
    }

    return res.rows[0];
}