import nodemailer from "nodemailer";
import logger from "../utils/logger.js";

/**
 * Sends a password recovery email with an OTP code.
 * @param {string} recipient_email - The email address to send the OTP to
 * @param {string} OTP - The one-time password to include in the email
 * @returns {Promise<{message: string}>} Resolves with success message or rejects with error
 * @author Refactored from frontend/Server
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
