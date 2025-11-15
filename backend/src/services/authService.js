import pool from "../utils/pgClient.js";

export async function registerUser(username, password, full_name, email) {
    const client = await pool.connect();
    let res;

    try {
        // using the above template insert the row
        res = await client.query(
            'INSERT INTO users (username, full_name, password_hash, email, signup_date, is_active, created_at, updated_at) VALUES ($1, $2, $3, $4, NOW(), TRUE, NOW(), NOW()) RETURNING user_id, username',
            [username, fullName, password, email]
        );
    } catch (err) {
        if (err.code === '23505') { // unique_violation
            return null;
        }
        throw err;
    } finally {
        client.release();
    }

    return res.rows[0];
}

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