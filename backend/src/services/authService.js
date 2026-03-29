import bcrypt from "bcrypt";
import pool from "../clients/pgClient.js";
import getMongo from "../clients/mongoClient.js";

/**
 * Registers a new user in both PostgreSQL and MongoDB.
 * @param {string} username - The desired username of the new user
 * @param {string} password - The user's password (pre-hashed in authController)
 * @param {string} full_name - The user's full name
 * @param {string} email - The user's email address
 * @returns {Promise<Object|null>} The newly created user object or null if username/email already exists
 * @throws {Error} If database error occurs other than unique constraint violation
 * @author Ethan Williamson (logic) Elizabeth Hickmott (psyeh8 - docs)
 */
export async function registerUser(username, password, full_name, email) {
  const client = await pool.connect();
  let res;

  try {
    // Insert user into PostgreSQL
    res = await client.query(
      'INSERT INTO users (username, full_name, password_hash, email, signup_date, is_active, created_at, updated_at) VALUES ($1, $2, $3, $4, NOW(), TRUE, NOW(), NOW()) RETURNING user_id, username',
      [username, full_name, password, email],
    );
  } catch (err) {
    // PostgreSQL error code 23505 indicates unique constraint violation
    if (err.code === '23505') {
      return null;
    }
    throw err;
  } finally {
    client.release();
  }

  // Also add to MongoDB feature store for ML model training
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
 * Authenticates a user by validating credentials against PostgreSQL.
 * @param {string} username - The username of the user
 * @param {string} password - The password of the user
 * @returns {Promise<Object|null>} User object if credentials match and user is active, otherwise null
 * @author Ethan Williamson
 */
export async function loginUser(username, password) {
  const client = await pool.connect();
  let res;

  try {
    res = await client.query(
      `SELECT user_id, username
       FROM users
       WHERE username = $1 AND password = $2 AND is_active = TRUE`,
      [username, password],
    );
  } finally {
    client.release();
  }

  if (res.rows.length === 0) {
    return null;
  }

  return res.rows[0];
}

/**
 * Verifies a user's password by user_id.
 * @param {string} userId - User identifier
 * @param {string} password - Plain text password to verify
 * @returns {Promise<boolean>}
 */
export async function verifyUserPasswordById(userId, password) {
  const client = await pool.connect();
  try {
    const res = await client.query(
      `SELECT password_hash FROM users WHERE user_id = $1`,
      [userId]
    );
    if (res.rows.length === 0) return false;
    return bcrypt.compare(password, res.rows[0].password_hash);
  } finally {
    client.release();
  }
}