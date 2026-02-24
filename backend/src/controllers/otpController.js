import { sendRecoveryEmail } from "../services/otpService.js";

/**
 * Handles the request to send a password recovery email with OTP.
 * @param {*} req - Express request object containing recipient_email and OTP in body
 * @param {*} res - Express response object
 * @returns - sends a JSON response with success or error message
 * @author - Refactored from frontend/Server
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
