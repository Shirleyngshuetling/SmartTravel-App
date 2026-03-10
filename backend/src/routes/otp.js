import express from "express";
import { sendRecoveryEmailHandler } from "../controllers/otpController.js";

const router = express.Router();

/**
 * OTP routes for password recovery functionality.
 * @author - Refactored from frontend/Server
 */

// POST /api/otp/send_recovery_email
router.post("/send_recovery_email", sendRecoveryEmailHandler);

export default router;
