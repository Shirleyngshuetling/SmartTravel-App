import bcrypt from "bcrypt";
import pool from "../clients/pgClient.js";
import jwt from "jsonwebtoken";
import logger from "../utils/logger.js";

const DEFAULT_INACTIVITY_DEACTIVATION_DAYS = 90;
const DEFAULT_SALT_ROUNDS = 10;
const PASSWORD_RESET_TOKEN_PURPOSE = "password_reset";

/**
 * Domain-level error for auth service operations.
 * Controllers map these to HTTP responses using the attached status code.
 */
export class AuthServiceError extends Error {
  constructor(message, status = 500) {
    super(message);
    this.name = "AuthServiceError";
    this.status = status;
  }
}

const getSaltRounds = () => {
  const parsed = Number.parseInt(process.env.SALT_ROUNDS || "", 10);
  if (Number.isFinite(parsed) && parsed > 0) return parsed;
  return DEFAULT_SALT_ROUNDS;
};

const getInactivityDeactivationDays = () => {
  const parsed = Number.parseInt(process.env.INACTIVITY_DEACTIVATION_DAYS || "", 10);
  if (Number.isFinite(parsed) && parsed > 0) return parsed;
  return DEFAULT_INACTIVITY_DEACTIVATION_DAYS;
};

const getPasswordResetTokenSecret = () => {
  return process.env.RESET_PASSWORD_TOKEN_SECRET || process.env.JWT_SECRET || "yuH?H/68Gd#vg%2";
};

const normalizeRegisterInput = (
  usernameOrPayload,
  password,
  full_name,
  email,
  age,
  budget_limit,
) => {
  if (typeof usernameOrPayload === "object" && usernameOrPayload !== null) {
    return {
      username: usernameOrPayload.username,
      password: usernameOrPayload.password,
      full_name: usernameOrPayload.full_name,
      email: usernameOrPayload.email,
      age: usernameOrPayload.age,
      budget_limit: usernameOrPayload.budget_limit,
    };
  }

  return {
    username: usernameOrPayload,
    password,
    full_name,
    email,
    age,
    budget_limit,
  };
};

const normalizeLoginInput = (usernameOrPayload, password) => {
  if (typeof usernameOrPayload === "object" && usernameOrPayload !== null) {
    return {
      username: usernameOrPayload.username,
      password: usernameOrPayload.password,
    };
  }

  return {
    username: usernameOrPayload,
    password,
  };
};

const normalizeUpdateEmailInput = (payloadOrUserId, currentPassword, newEmail) => {
  if (typeof payloadOrUserId === "object" && payloadOrUserId !== null) {
    return {
      userId: payloadOrUserId.userId,
      currentPassword: payloadOrUserId.currentPassword,
      newEmail: payloadOrUserId.newEmail,
    };
  }

  return {
    userId: payloadOrUserId,
    currentPassword,
    newEmail,
  };
};

/**
 * Registers a new user in PostgreSQL.
 * Supports both object payload and legacy positional signature.
 *
 * Object payload signature:
 * registerUser({ username, password, full_name, email, age, budget_limit })
 *
 * Legacy signature:
 * registerUser(username, password, full_name, email, age, budget_limit)
 *
 * @param {Object|string} usernameOrPayload - Payload object or username string.
 * @param {string} [password] - Plain-text password (legacy signature only).
 * @param {string} [full_name] - Full name (legacy signature only).
 * @param {string} [email] - Email address (legacy signature only).
 * @param {number|string} [age] - User age (legacy signature only).
 * @param {number|string} [budget_limit] - User price sensitivity/budget limit (legacy signature only).
 * @returns {Promise<{user_id: string, username: string}>} Newly created user summary.
 * @throws {AuthServiceError} With status 409 when username/email uniqueness constraints are violated.
 * @throws {Error} For unexpected database errors.
 * @author Ethan Williamson (original auth flow), Elizabeth Hickmott (original docs)
 */
export async function registerUser(
  usernameOrPayload,
  password,
  full_name,
  email,
  age,
  budget_limit,
) {
  const payload = normalizeRegisterInput(
    usernameOrPayload,
    password,
    full_name,
    email,
    age,
    budget_limit,
  );

  const client = await pool.connect();
  try {
    const hashedPassword = await bcrypt.hash(payload.password, getSaltRounds());

    const result = await client.query(
      `INSERT INTO users
      (username, full_name, password_hash, email, age, price_sensitivity, is_active, created_at, updated_at)
      VALUES ($1, $2, $3, $4, $5, $6, TRUE, NOW(), NOW())
      RETURNING user_id, username`,
      [
        payload.username,
        payload.full_name,
        hashedPassword,
        payload.email.toLowerCase(),
        payload.age,
        payload.budget_limit,
      ],
    );

    return result.rows[0];
  } catch (err) {
    if (err.code === "23505") {
      throw new AuthServiceError("Username already exists, try another!", 409);
    }
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Authenticates user credentials, applies inactivity policy, and returns token + profile payload.
 * Supports both legacy positional args and object payload.
 *
 * Object payload signature:
 * loginUser({ username, password })
 *
 * Legacy signature:
 * loginUser(username, password)
 *
 * @param {Object|string} usernameOrPayload - Payload object or username string.
 * @param {string} [password] - Plain-text password (legacy signature only).
 * @returns {Promise<{token: string, user: {
 *   user_id: string,
 *   username: string,
 *   preferred_language: string,
 *   preferred_distance_unit: string,
 *   preferred_temperature_unit: string,
 *   preferred_currency: string
 * }}>} Auth token with user preference snapshot.
 * @throws {AuthServiceError} With status 401 for invalid credentials, 403 for deactivated accounts.
 * @throws {Error} For unexpected database errors.
 * @author Ethan Williamson
 */
export async function loginUser(usernameOrPayload, password) {
  const payload = normalizeLoginInput(usernameOrPayload, password);

  const client = await pool.connect();
  try {
    const result = await client.query(
      `SELECT user_id, username, password_hash,
              preferred_language, preferred_distance_unit, preferred_temperature_unit, preferred_currency,
              is_active, last_login, created_at
       FROM users
       WHERE username = $1`,
      [payload.username],
    );

    if (result.rows.length === 0) {
      throw new AuthServiceError("Incorrect username or password.", 401);
    }

    const user = result.rows[0];
    const inactivityDays = getInactivityDeactivationDays();

    if (user.is_active === false) {
      throw new AuthServiceError("Account is deactivated. Please contact support.", 403);
    }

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
      throw new AuthServiceError(
        `Account deactivated after ${inactivityDays} days of inactivity.`,
        403,
      );
    }

    const match = await bcrypt.compare(payload.password, user.password_hash);
    if (!match) {
      throw new AuthServiceError("Incorrect username or password.", 401);
    }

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

    const token = jwt.sign(
      { user_id: user.user_id, username: user.username },
      process.env.JWT_SECRET || "yuH?H/68Gd#vg%2",
      { expiresIn: "1h" },
    );

    return {
      token,
      user: {
        user_id: user.user_id,
        username: user.username,
        preferred_language: user.preferred_language,
        preferred_distance_unit: user.preferred_distance_unit,
        preferred_temperature_unit: user.preferred_temperature_unit,
        preferred_currency: user.preferred_currency,
      },
    };
  } finally {
    client.release();
  }
}

/**
 * Resets password for a user identified by a verified reset token.
 *
 * @param {string} resetToken - Short-lived password reset token issued after OTP verification.
 * @param {string} newPassword - New plain-text password to hash and persist.
 * @returns {Promise<void>}
 * @throws {AuthServiceError} With status 401 for invalid/expired tokens and 404 for missing users.
 * @throws {Error} For unexpected database errors.
 */
export async function resetPasswordByToken(resetToken, newPassword) {
  let decodedToken;

  try {
    decodedToken = jwt.verify(resetToken, getPasswordResetTokenSecret());
  } catch {
    throw new AuthServiceError("Reset link/token is invalid or expired", 401);
  }

  if (decodedToken?.purpose !== PASSWORD_RESET_TOKEN_PURPOSE || !decodedToken?.user_id) {
    throw new AuthServiceError("Reset link/token is invalid or expired", 401);
  }

  const client = await pool.connect();
  try {
    const hashedPassword = await bcrypt.hash(newPassword, getSaltRounds());

    const result = await client.query(
      `UPDATE users 
       SET password_hash = $1, updated_at = NOW() 
       WHERE user_id = $2`,
      [hashedPassword, decodedToken.user_id],
    );

    if (result.rowCount === 0) {
      throw new AuthServiceError("User not found", 404);
    }
  } finally {
    client.release();
  }
}

/**
 * Updates a user's email after validating their current password.
 * Supports both payload object and positional args.
 *
 * Object payload signature:
 * updateUserEmail({ userId, currentPassword, newEmail })
 *
 * @param {Object|string} payloadOrUserId - Payload object or user ID string.
 * @param {string} [currentPassword] - Current plain-text password (legacy signature only).
 * @param {string} [newEmail] - New email value (legacy signature only).
 * @returns {Promise<void>}
 * @throws {AuthServiceError} With status 401 for invalid password, 404 for missing users, 409 for duplicate email.
 * @throws {Error} For unexpected database errors.
 * @author Shirley Ng
 */
export async function updateUserEmail(payloadOrUserId, currentPassword, newEmail) {
  const payload = normalizeUpdateEmailInput(payloadOrUserId, currentPassword, newEmail);

  const client = await pool.connect();
  try {
    const userRes = await client.query(
      "SELECT password_hash FROM users WHERE user_id = $1",
      [payload.userId],
    );

    const user = userRes.rows[0];
    if (!user) {
      throw new AuthServiceError("User not found", 404);
    }

    const isMatch = await bcrypt.compare(payload.currentPassword, user.password_hash);
    if (!isMatch) {
      throw new AuthServiceError("Incorrect current password", 401);
    }

    await client.query(
      "UPDATE users SET email = $1 WHERE user_id = $2",
      [payload.newEmail.toLowerCase(), payload.userId],
    );
  } catch (err) {
    if (err instanceof AuthServiceError) {
      throw err;
    }

    if (err.code === "23505") {
      throw new AuthServiceError("Email already exists", 409);
    }

    throw err;
  } finally {
    client.release();
  }
}

/**
 * Verifies a user's password by user_id.
 * @param {string} userId - User identifier.
 * @param {string} password - Plain text password to validate.
 * @returns {Promise<boolean>} True if password hash matches, otherwise false.
 * @throws {Error} For unexpected database errors.
 */
export async function verifyUserPasswordById(userId, password) {
  const client = await pool.connect();
  try {
    const res = await client.query(
      `SELECT password_hash FROM users WHERE user_id = $1`,
      [userId],
    );
    if (res.rows.length === 0) return false;
    return bcrypt.compare(password, res.rows[0].password_hash);
  } finally {
    client.release();
  }
}