import crypto from "crypto";
import jwt from "jsonwebtoken";
import pool from "../clients/pgClient.js";
import redis from "../clients/redisClient.js";
import nodemailer from "nodemailer";
import logger from "../utils/logger.js";

const PASSWORD_RESET_OTP_PREFIX = "password_reset:challenge";
const DEFAULT_PASSWORD_RESET_OTP_TTL_SECONDS = 600;
const DEFAULT_PASSWORD_RESET_OTP_MAX_ATTEMPTS = 5;
const DEFAULT_PASSWORD_RESET_TOKEN_TTL = "15m";
const PASSWORD_RESET_TOKEN_PURPOSE = "password_reset";

/**
 * Domain-level error for OTP service operations.
 * Controllers map these to HTTP responses using the attached status code.
 */
export class OtpServiceError extends Error {
  constructor(message, status = 500) {
    super(message);
    this.name = "OtpServiceError";
    this.status = status;
  }
}

const getPasswordResetOtpTtlSeconds = () => {
  const parsed = Number.parseInt(process.env.PASSWORD_RESET_OTP_TTL_SECONDS || "", 10);
  if (Number.isFinite(parsed) && parsed > 0) return parsed;
  return DEFAULT_PASSWORD_RESET_OTP_TTL_SECONDS;
};

const getPasswordResetOtpMaxAttempts = () => {
  const parsed = Number.parseInt(process.env.PASSWORD_RESET_OTP_MAX_ATTEMPTS || "", 10);
  if (Number.isFinite(parsed) && parsed > 0) return parsed;
  return DEFAULT_PASSWORD_RESET_OTP_MAX_ATTEMPTS;
};

const getPasswordResetTokenSecret = () => {
  return process.env.RESET_PASSWORD_TOKEN_SECRET || process.env.JWT_SECRET || "yuH?H/68Gd#vg%2";
};

const getPasswordResetTokenTtl = () => {
  return process.env.RESET_PASSWORD_TOKEN_TTL || DEFAULT_PASSWORD_RESET_TOKEN_TTL;
};

const getOtpHashSecret = () => {
  return process.env.OTP_HASH_SECRET || getPasswordResetTokenSecret();
};

const hashOtp = (otp) => {
  return crypto.createHash("sha256").update(`${otp}:${getOtpHashSecret()}`).digest("hex");
};

const normalizeIdentifier = (value) => {
  return String(value || "").trim().toLowerCase();
};

const buildOtpKey = (challengeId) => {
  return `${PASSWORD_RESET_OTP_PREFIX}:${challengeId}`;
};

const maskEmail = (email) => {
  const [local, domain] = String(email || "").split("@");
  if (!local || !domain) return "your email";
  if (local.length <= 2) return `${local[0] || "*"}*@${domain}`;
  return `${local[0]}${"*".repeat(local.length - 2)}${local[local.length - 1]}@${domain}`;
};

const incrementFailedOtpAttempt = async (otpKey, otpSession) => {
  const attempts = Number(otpSession?.attempts || 0) + 1;
  const maxAttempts = getPasswordResetOtpMaxAttempts();

  if (attempts >= maxAttempts) {
    await redis.del(otpKey);
    return;
  }

  const ttl = await redis.ttl(otpKey);
  if (ttl > 0) {
    await redis.setex(
      otpKey,
      ttl,
      JSON.stringify({
        ...otpSession,
        attempts,
      }),
    );
    return;
  }

  await redis.del(otpKey);
};

const findUserByResetIdentifier = async (client, identifier) => {
  return client.query(
    `SELECT user_id, email
     FROM users
     WHERE LOWER(email) = $1 OR LOWER(username) = $1
     LIMIT 1`,
    [identifier],
  );
};

const buildPasswordResetOtp = () => {
  return String(Math.floor(100000 + Math.random() * 900000));
};

/**
 * Creates and dispatches a password-reset OTP challenge.
 *
 * Workflow:
 * 1) Resolve user by email or username.
 * 2) Generate and hash OTP.
 * 3) Store challenge in Redis with TTL + attempt counter.
 * 4) Send OTP email to the account's registered email address.
 *
 * @param {string} rawIdentifier - Email or username entered by the user.
 * @returns {Promise<{message: string, challengeId?: string, deliveryHint?: string, expiresInSeconds?: number}>}
 * Generic success messages are intentionally returned for unknown identifiers to avoid account enumeration.
 * @throws {OtpServiceError} With status 400 for missing identifiers.
 * @throws {Error} For unexpected DB/cache/mail errors.
 * @author Shirley Ng
 */
export const requestPasswordResetOtp = async (rawIdentifier) => {
  const identifier = normalizeIdentifier(rawIdentifier);
  if (!identifier) {
    throw new OtpServiceError("Email or username is required", 400);
  }

  let client;
  try {
    client = await pool.connect();

    const userResult = await findUserByResetIdentifier(client, identifier);
    if (userResult.rows.length === 0) {
      // Keep response generic to avoid account enumeration.
      return {
        message: "If an account exists for that identifier, an OTP has been sent. Reminder: Pls use the email you used to sign up for the account to reset password",
      };
    }

    const user = userResult.rows[0];
    const otp = buildPasswordResetOtp();
    const challengeId = crypto.randomUUID();
    const otpTtlSeconds = getPasswordResetOtpTtlSeconds();
    const otpKey = buildOtpKey(challengeId);

    await redis.setex(
      otpKey,
      otpTtlSeconds,
      JSON.stringify({
        userId: user.user_id,
        email: String(user.email || "").toLowerCase(),
        otpHash: hashOtp(otp),
        attempts: 0,
      }),
    );

    await sendRecoveryEmail(String(user.email || "").toLowerCase(), otp);

    return {
      message: "OTP sent successfully",
      challengeId,
      deliveryHint: maskEmail(user.email),
      expiresInSeconds: otpTtlSeconds,
    };
  } finally {
    if (client) {
      client.release();
    }
  }
};

/**
 * Verifies an OTP challenge and returns a short-lived reset token.
 *
 * @param {{challengeId: string, otp: string}} params - Challenge and OTP code submitted by user.
 * @returns {Promise<{message: string, resetToken: string}>} Verification status with JWT reset token.
 * @throws {OtpServiceError} With status 400 for malformed/expired challenges and 401 for invalid OTP.
 * @throws {Error} For unexpected cache/signing errors.
 * @author Shirley Ng
 */
export const verifyPasswordResetOtp = async ({ challengeId, otp }) => {
  const normalizedChallengeId = String(challengeId || "").trim();
  const normalizedOtp = String(otp || "").trim();

  if (!normalizedChallengeId || !normalizedOtp) {
    throw new OtpServiceError("challengeId and otp are required", 400);
  }

  const otpKey = buildOtpKey(normalizedChallengeId);
  const cachedSession = await redis.get(otpKey);
  if (!cachedSession) {
    throw new OtpServiceError("OTP is invalid or has expired", 400);
  }

  let otpSession;
  try {
    otpSession = JSON.parse(cachedSession);
  } catch {
    await redis.del(otpKey);
    throw new OtpServiceError("OTP is invalid or has expired", 400);
  }

  if (!/^\d{4,8}$/.test(normalizedOtp)) {
    await incrementFailedOtpAttempt(otpKey, otpSession);
    throw new OtpServiceError("Incorrect OTP", 401);
  }

  if (otpSession.otpHash !== hashOtp(normalizedOtp)) {
    await incrementFailedOtpAttempt(otpKey, otpSession);
    throw new OtpServiceError("Incorrect OTP", 401);
  }

  await redis.del(otpKey);

  const resetToken = jwt.sign(
    {
      user_id: otpSession.userId,
      purpose: PASSWORD_RESET_TOKEN_PURPOSE,
    },
    getPasswordResetTokenSecret(),
    { expiresIn: getPasswordResetTokenTtl() },
  );

  return {
    message: "OTP verified",
    resetToken,
  };
};

/**
 * Sends a password recovery email with an OTP code.
 * @param {string} recipient_email - The email address to send the OTP to
 * @param {string} OTP - The one-time password to include in the email
 * @returns {Promise<{message: string}>} Resolves with success message or rejects with error
 * @author Refactored from frontend/Server
 * @author Qusai Altobi
 */
export async function sendRecoveryEmail(recipient_email, OTP) {
  return new Promise((resolve, reject) => {
    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: process.env.MY_EMAIL,
        pass: process.env.MY_PASSWORD,
      },
    });

    const mail_configs = {
      from: process.env.MY_EMAIL,
      to: recipient_email,
      subject: "Smart Travel PASSWORD RECOVERY",
      html: `<h1>Your OTP is: ${OTP}</h1><p>Use this to reset your password.</p>`,
    };

    transporter.sendMail(mail_configs, (error) => {
      if (error) {
        logger.error("OTP email send error", { error: error.message, recipient: recipient_email });
        return reject({ message: "Error sending email" });
      }
      return resolve({ message: "Email sent successfully" });
    });
  });
}
