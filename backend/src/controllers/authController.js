import bcrypt from "bcrypt";
import pool from "../clients/pgClient.js";
import jwt from "jsonwebtoken";
import logger from "../utils/logger.js";

/**
 * Registers a new user in the system.
 * Validates username and password, hashes the password, and creates a user record.
 * @param {Object} req - Express request object (expects body.username, body.password, body.full_name, body.email, body.age, body.budget_limit)
 * @param {Object} res - Express response object
 * @returns {Promise<void>} JSON response with user_id and username on success, or error message on failure
 * @author Elizabeth Hickmott
 */
export const registerUserHandler = async (req, res) => {
  const { username, password, full_name, email, age, budget_limit } = req.body; 

  if (!username || !password) 
    return res.status(400).json({ message: "Username and password required" });

  try {
    // Ensure SALT_ROUNDS is a number so bcrypt doesn't crash
    const saltRounds = parseInt(process.env.SALT_ROUNDS) || 10;
    const hashPassword = await bcrypt.hash(password, saltRounds);

    const client = await pool.connect();
    try {
      const result = await client.query(
        `INSERT INTO users
        (username, full_name, password_hash, email, age, price_sensitivity, signup_date, is_active, created_at, updated_at)
        VALUES ($1, $2, $3, $4, $5, $6, NOW(), TRUE, NOW(), NOW())
        RETURNING user_id, username`,
        [username, full_name, hashPassword, email.toLowerCase(), age, budget_limit],
      );

      // Send success message to frontend that the user has created an account
      res.status(201).json({
        message: "User registered successfully!",
        // Return the user_id and username
        user: result.rows[0],
      });
    } catch (err) {
      // PostgreSQL error code 23505 indicates unique constraint violation
      if (err.code === "23505") {
        return res.status(409).json({ message: "Username already exists, try another!" });
      }
      // If any other error occurs, rethrow it
      throw err;
    } finally {
      // Always release database connection back to the pool
      client.release();
    }
  } catch (err) {
    logger.error("Registration error", { error: err.message });
    res.status(500).json({ error: err.message });
  }
 
};


/**
 * Authenticates a user and generates a JWT token.
 * Validates credentials against stored password hash and returns token on success.
 * @param {Object} req - Express request object (expects body.username, body.password)
 * @param {Object} res - Express response object
 * @returns {Promise<void>} JSON response with JWT token and user info on success, or error message on failure
 * @author Elizabeth Hickmott
 */
export const loginUserHandler = async (req, res) => {
  // Extract username and password from request body
  const { username, password } = req.body;

  // Check that both fields have been entered
  if (!username || !password) {
    return res.status(400).json({ message: "Username and password required" });
  }

  let client;
  try {
    // Connect to PostgreSQL
    client = await pool.connect();

    // Query database for the user with the given username
    // Only select active users (is_active=TRUE)
    const result = await client.query(
      `SELECT user_id, username, password_hash
       FROM users
       WHERE username = $1 AND is_active = TRUE`,
      [username.trim()],
    );

    // If no user is found, they do not have an account
    if (result.rows.length === 0) {
      return res.status(401).json({ message: "Incorrect username or password." });
    }

    const user = result.rows[0];

    // Compare the input password with the hashed password stored in database using bcrypt
    const match = await bcrypt.compare(password, user.password_hash);

    // If it doesn't match, user has not entered correct login details
    if (!match) {
      return res.status(401).json({ message: "Incorrect username or password." });
    }

    // Create a JWT token to contain the user_id and username, signed with a secret key which expires in one hour
    const token = jwt.sign(
      { user_id: user.user_id, username: user.username },
      process.env.JWT_SECRET || "yuH?H/68Gd#vg%2",
      { expiresIn: "1h" },
    );

    // If login details are successful, send a message with the token
    res.json({
      message: "Login successful",
      token,
      user: { user_id: user.user_id, username: user.username },
    });
  } catch (err) {
    logger.error("Login error", { error: err.message });
    res.status(500).json({ error: err.message });
  } finally {
    if (client) {
      // Release database connection
      client.release();
    }
  }
};
