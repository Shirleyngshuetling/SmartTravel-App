import express from "express";
import { sendRecoveryEmailHandler } from "../controllers/otpController.js";

const router = express.Router();

/**
 * OTP (One-Time Password) routes for password recovery functionality.
 * @author Refactored from frontend/Server
 */

// POST /api/otp/send_recovery_email - Sends OTP recovery email to user
router.post("/send_recovery_email", sendRecoveryEmailHandler);

export default router;
