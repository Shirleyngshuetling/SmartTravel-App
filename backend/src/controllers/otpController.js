import { sendRecoveryEmail } from "../services/otpService.js";

/**
 * Sends a password recovery email with an OTP code.
 * @param {Object} req - Express request object (expects body.recipient_email and body.OTP)
 * @param {Object} res - Express response object
 * @returns {Promise<void>} JSON response with success or error message
 * @author Qusai Altobi
 */
export const sendRecoveryEmailHandler = async (req, res) => {
  const { recipient_email, OTP } = req.body;

  if (!recipient_email || !OTP) {
    return res.status(400).json({ message: "Email and OTP are required" });
  }

  try {
    const response = await sendRecoveryEmail(recipient_email, OTP);
    res.status(200).json(response);
  } catch (error) {
    res.status(500).json({ message: error.message || "Error sending email" });
  }
};
