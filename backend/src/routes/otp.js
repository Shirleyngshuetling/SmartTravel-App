import express from "express";
import {
	requestPasswordResetOtpHandler,
	sendRecoveryEmailHandler,
	verifyPasswordResetOtpHandler,
} from "../controllers/otpController.js";

const router = express.Router();

/**
 * OTP (One-Time Password) routes for password recovery functionality.
 * @author Refactored from frontend/Server
 */

// POST /api/otp/send_recovery_email - Sends OTP recovery email to user
router.post("/send_recovery_email", sendRecoveryEmailHandler);

// POST /api/otp/request-password-reset - Generates/stores OTP challenge and sends OTP to account email
router.post("/request-password-reset", requestPasswordResetOtpHandler);

// POST /api/otp/verify-password-reset-otp - Verifies OTP challenge and returns reset token
router.post("/verify-password-reset-otp", verifyPasswordResetOtpHandler);

export default router;
