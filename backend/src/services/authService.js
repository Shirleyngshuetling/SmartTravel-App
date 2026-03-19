import pool from "../clients/pgClient.js";
import getMongo from "../clients/mongoClient.js";

/**
 * This function registers a new user in both PostgreSQL and MongoDB.
 * @param username - the desired username of the new user
 * @param password - the user's password (hashed in authController)
 * @param full_name - the user's full name
 * @param email - the user's email address
 * @returns {Promise<*|null>} - the newly created user or null if username/email already exists.
 * @throws - will throw if database has an error occuring other than unique violation.
 * @author Ethan Williamson (logic) Elizabeth Hickmott (psyeh8 - docs)
 */
export async function registerUser(username, password, full_name, email) {
    const client = await pool.connect();
    let res;

    try {
        res = await client.query( //inserts user into postgreSQL
            'INSERT INTO users (username, full_name, password_hash, email, signup_date, is_active, created_at, updated_at) VALUES ($1, $2, $3, $4, NOW(), TRUE, NOW(), NOW()) RETURNING user_id, username',
            [username, full_name, password, email]
        );
    } catch (err) {
        if (err.code === '23505') { // unique_violation (username/email already exists)
            return null;
        }
        throw err;
    } finally {
        client.release();
    }

    // also add to mongo db feature store

    const mongoClient = getMongo();
    const feature_store = mongoClient.collection("feature_store");
    
    
    await feature_store.insertOne({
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

/**
 * Logs in a user by validating the username and password against PostgreSQL
 * @param username - the username of the user
 * @param password - the password of the user
 * @returns {Promise<*|null>} - returns user object if the credentials match and user is active, otherwise return null.
 * @author Ethan Williamson (logic) Elizabeth Hickmott (psyeh8 - docs)
 */
export async function loginUser(username, password) {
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