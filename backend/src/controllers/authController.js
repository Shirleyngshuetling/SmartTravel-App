import bcrypt from "bcrypt";
import pool from "../clients/pgClient.js";
import jwt from "jsonwebtoken";
import logger from "../utils/logger.js";

   /**
     * This is to validate a username. There should be no spaces, 3-20 characters, should be made of letters, numbers + underscores only.
     */
   const validateUsername = (value) => {
    if (!value.trim()) return 'Username is required';
    if(/\s/.test(value)) return 'Username cannot contain spaces';
    if(value.length < 3) return "Username must be at least three characters";
    if(value.length >20) return 'Username must be twenty chracters or fewer';
    if(!/^[a-zA-Z0-9_]+$/.test(value)) return 'Username can only contain letters, numbers, and underscores';
    return null;
  }

  /**
   * This is to validate a full name. This should be made of letters, spaces and more then 2 characters
   */
  const validateFullName = (value) => {
    if(!value.trim()) return 'Full name is required';
    if(value.trim().length < 1) return 'Full name must be at least 1 characters';
    if(!/^[a-zA-Z\s'-]+$/.test(value.trim())) return 'Full name can only contain letters, spaces, hyphens, and apostrophes';
    return null;
  }

  /**
   * This is to validate an age. They must be between 13 and 130. 
   * @param {} value 
   * @returns 
   */
  const validateAge = (value) => {
    // Handle undefined/null
    if (value === undefined || value === null) {
      return 'Age is required';
    }

    // Convert EVERYTHING to string safely
    const strValue = String(value).trim();

    if (!strValue) return 'Age is required';
    if (!/^\d+$/.test(strValue)) return 'Age must be a whole number (no letters of symbols)';

    const num = parseInt(strValue, 10);

    if (num < 13) return 'You must be at least 13 years old to sign up';
    if (num > 130) return 'Age is invalid';

    return null;
  }


  /**
   * This vaidates an email address! HSould have no double dots, only valid characters, correct format such as local@domain.com 
   * @param {*} value 
   * @returns 
   */
  const validateEmail = (value) => {
    if(!value.trim()) return 'Email is required';
    if(!value.includes('@')) return 'Email must contain an @ symbol';
    const parts = value.split('@');
    if(parts.length !== 2) return 'Email can only contain one @ symbol';
    const [local, domain] = parts; //split the email up into the local name and the doman (aka where the email is e.g. gmail)
    if(!local) return 'Email must have content before the @ symbol';
    if(!domain) return 'Email must have a domain after the @';
    if(!domain.includes('.')) return 'The email domain must contain a dot (e.g. gmail.com)';
    if(domain.startsWith('.') || domain.endsWith('.')) return 'Email domain cannot start or end with a dot';
    if(/\.\./.test(value)) return 'Email cannot contain consecutive dots';
    const email = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/; //-> FOund on: https://www.geeksforgeeks.org/javascript/how-to-validate-email-address-using-regexp-in-javascript/ (back up for final check)
    if(!email.test(value.trim())) return 'Please enter a valid email address'; 
    return null;
  }

  /**
   * This validates a password! Should contain at least: 8 character, one uppercase letter, one lowercase letter, one digit, one special character
   */
  const validatePassword = (value) => {
    if(!value) return 'Password is required';
    if(value.length < 8) return 'Password must be at least 8 characters';
    if(!/[A-Z]/.test(value)) return 'Password must contain at least one uppercase letter'
    if(!/[a-z]/.test(value)) return 'Password must contain at least one lowercase letter'
    if(!/[0-9]/.test(value)) return 'Password must contain at least one number'
    if(!/[^a-zA-Z0-9]/.test(value)) return 'Password must contain at least one special character e.g. !@#$%'
    return null;
  }

const DEFAULT_INACTIVITY_DEACTIVATION_DAYS = 90;

const getInactivityDeactivationDays = () => {
  const parsed = Number.parseInt(process.env.INACTIVITY_DEACTIVATION_DAYS || "", 10);
  if (Number.isFinite(parsed) && parsed > 0) return parsed;
  return DEFAULT_INACTIVITY_DEACTIVATION_DAYS;
};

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

  if (!username || !password) {
    return res.status(400).json({
      message: "Username and password required"
    });
  }

  if (full_name) {
    const fullNameError = validateFullName(full_name);
    if (fullNameError) return res.status(400).json({ message: fullNameError });
  }
  
  if (email) {
    const emailError = validateEmail(email);
    if (emailError) return res.status(400).json({ message: emailError });
  }


 
    const ageError = validateAge(age);
    if (ageError) return res.status(400).json({ message: ageError });
 
    
    if (full_name && full_name.trim().length < 2) {
        return res.status(400).json({ message: "Full name must be at least 2 characters" });
    }
    if (full_name.trim().length > 100) {
        return res.status(400).json({ message: "Full name must be 100 characters or fewer" });
    }
 

  try {
    // Ensure SALT_ROUNDS is a number so bcrypt doesn't crash
    const saltRounds = parseInt(process.env.SALT_ROUNDS) || 10;
    const hashPassword = await bcrypt.hash(password, saltRounds);

    const client = await pool.connect();
    try {
      const result = await client.query(
        `INSERT INTO users
        (username, full_name, password_hash, email, age, price_sensitivity, is_active, created_at, updated_at)
        VALUES ($1, $2, $3, $4, $5, $6, TRUE, NOW(), NOW())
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
    const result = await client.query(
      `SELECT user_id, username, password_hash,
              preferred_language, preferred_distance_unit, preferred_temperature_unit, preferred_currency,
              is_active, last_login, created_at
       FROM users
       WHERE username = $1`,
      [username.trim()],
    );

    // If no user is found, they do not have an account
    if (result.rows.length === 0) {
      return res.status(401).json({ message: "Incorrect username or password." });
    }

    const user = result.rows[0];
    const inactivityDays = getInactivityDeactivationDays();

    if (user.is_active === false) {
      return res.status(403).json({
        message: "Account is deactivated. Please contact support.",
      });
    }

    // Auto-deactivate stale accounts based on the most recent activity timestamp.
    const deactivationResult = await client.query(
      `UPDATE users
       SET is_active = FALSE,
           updated_at = NOW()
       WHERE user_id = $1
         AND is_active = TRUE
         AND COALESCE(last_login, created_at) < NOW() - make_interval(days => $2::int)
       RETURNING user_id`,
      [user.user_id, inactivityDays],
    );

    if (deactivationResult.rowCount > 0) {
      return res.status(403).json({
        message: `Account deactivated after ${inactivityDays} days of inactivity. Please contact support.`,
      });
    }

    // Compare the input password with the hashed password stored in database using bcrypt
    const match = await bcrypt.compare(password, user.password_hash);

    // If it doesn't match, user has not entered correct login details
    if (!match) {
      return res.status(401).json({ message: "Incorrect username or password." });
    }

    // Record real account activity at successful login.
    // Keep this non-blocking so transient DB write issues don't prevent sign-in.
    try {
      await client.query(
        `UPDATE users
         SET last_login = NOW(), is_active = TRUE
         WHERE user_id = $1`,
        [user.user_id],
      );
    } catch (updateErr) {
      logger.error("Login activity update failed", {
        user_id: user.user_id,
        error: updateErr.message,
      });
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
      user: {
        user_id: user.user_id,
        username: user.username,
        preferred_language: user.preferred_language,
        preferred_distance_unit: user.preferred_distance_unit,
        preferred_temperature_unit: user.preferred_temperature_unit,
        preferred_currency: user.preferred_currency,
      },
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
}

  /**
 * Handles resetting a user's password.
 * @param req - Express request object containing email and newPassword
 * @param res - Express response object
 */
export const resetPasswordHandler = async (req, res) => {
    const { email, newPassword } = req.body;

    if (!email || !newPassword) {
        return res.status(400).json({ message: "Email and new password are required" });
    }

    let client;
    try {
        const saltRounds = parseInt(process.env.SALT_ROUNDS) || 10;
        const hashedPassword = await bcrypt.hash(newPassword, saltRounds);

        client = await pool.connect();
        
        // Update the password_hash column in your users table
        const result = await client.query(
            `UPDATE users 
             SET password_hash = $1, updated_at = NOW() 
             WHERE email = $2`,
            [hashedPassword, email.toLowerCase()]
        );

        if (result.rowCount === 0) {
            return res.status(404).json({ message: "User not found with this email" });
        }

        res.status(200).json({ message: "Password updated successfully!" });
    } catch (err) {
        console.error("Reset password error:", err);
        res.status(500).json({ error: "Internal server error" });
    } finally {
        if (client) client.release();
    }
};

export const updateEmailHandler = async (req, res) => {
    const { userId, currentPassword, newEmail } = req.body;

    try {
        const client = await pool.connect();
        
        // 1. Get user's current hash from DB
        const userRes = await client.query('SELECT password_hash FROM users WHERE user_id = $1', [userId]);
        const user = userRes.rows[0];

        // 2. Verify current password
        const isMatch = await bcrypt.compare(currentPassword, user.password_hash);
        if (!isMatch) {
            return res.status(401).json({ message: "Incorrect current password" });
        }

        // 3. Update email
        await client.query('UPDATE users SET email = $1 WHERE user_id = $2', [newEmail.toLowerCase(), userId]);
        
        res.status(200).json({ message: "Email updated successfully" });
        client.release();
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
};