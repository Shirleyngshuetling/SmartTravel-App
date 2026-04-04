import {
  OtpServiceError,
  requestPasswordResetOtp,
  verifyPasswordResetOtp,
} from "../services/otpService.js";
import logger from "../utils/logger.js";

const normalizeIdentifier = (value) => String(value || "").trim();

/**
 * Handles OTP challenge creation for password reset.
 * Accepts either email or username and delegates challenge generation to the OTP service.
 *
 * @param {Object} req - Express request object (expects body.identifier).
 * @param {Object} res - Express response object.
 * @returns {Promise<void>} JSON payload containing generic success message or challenge metadata.
 * @author Shirley Ng
 */
export const requestPasswordResetOtpHandler = async (req, res) => {
  const identifier = normalizeIdentifier(req.body?.identifier);

  if (!identifier) {
    return res.status(400).json({ message: "Email or username is required" });
  }

  try {
    const payload = await requestPasswordResetOtp(identifier);
    return res.status(200).json(payload);
  } catch (error) {
    if (error instanceof OtpServiceError) {
      return res.status(error.status).json({ message: error.message });
    }

    logger.error("Password reset OTP request failed", { error: error.message });
    return res.status(500).json({ message: "Unable to process reset request right now" });
  }
};

/**
 * Handles OTP verification for password reset.
 * Delegates challenge verification to the OTP service and returns a reset token on success.
 *
 * @param {Object} req - Express request object (expects body.challengeId and body.otp).
 * @param {Object} res - Express response object.
 * @returns {Promise<void>} JSON payload containing verification result and reset token.
 * @author Shirley Ng
 */
export const verifyPasswordResetOtpHandler = async (req, res) => {
  const challengeId = String(req.body?.challengeId || "").trim();
  const otp = String(req.body?.otp || "").trim();

  if (!challengeId || !otp) {
    return res.status(400).json({ message: "challengeId and otp are required" });
  }

  try {
    const payload = await verifyPasswordResetOtp({ challengeId, otp });
    return res.status(200).json(payload);
  } catch (error) {
    if (error instanceof OtpServiceError) {
      return res.status(error.status).json({ message: error.message });
    }

    logger.error("Password reset OTP verification failed", { error: error.message });
    return res.status(500).json({ message: "Unable to verify OTP right now" });
  }
};

/**
 * Backward-compatible alias for older clients that call send_recovery_email.
 * This forwards to the newer password-reset OTP request flow.
 *
 * @param {Object} req - Express request object (accepts body.identifier or body.recipient_email).
 * @param {Object} res - Express response object
 * @returns {Promise<void>} JSON response from requestPasswordResetOtpHandler.
 * @author Qusai Altobi
 */
export const sendRecoveryEmailHandler = async (req, res) => {
  const identifier = req.body?.identifier || req.body?.recipient_email;
  req.body = {
    ...req.body,
    identifier,
  };

  return requestPasswordResetOtpHandler(req, res);
};
