import express from "express";
import {
  authenticateToken,
} from "../middleware/authMiddleware.js";

import {
  getUserProfileHandler,
  updateUserProfileHandler,
  exportUserDataHandler,
  deleteAccountHandler,
  submitOnboardingPreferencesHandler,
} from "../controllers/userController.js";

/**
 * User routes for profile management.
 * @author Ethan Williamson
 */
const router = express.Router();

// GET /api/user/profile - Returns logged-in user's profile data
router.get("/profile", authenticateToken, getUserProfileHandler);

// PATCH /api/user/profile - Updates logged-in user's profile data
router.patch("/profile", authenticateToken, updateUserProfileHandler);

// POST /api/user/onboarding - Stores onboarding preferences in feature_store (Mongo)
router.post("/onboarding", authenticateToken, submitOnboardingPreferencesHandler);

// GET /api/user/export-data - Returns all user data as JSON (GDPR Art. 20)
router.get("/export-data", authenticateToken, exportUserDataHandler);

// DELETE /api/user/account - Permanently deletes user account and all data (GDPR Art. 17)
router.delete("/account", authenticateToken, deleteAccountHandler);

export default router;
