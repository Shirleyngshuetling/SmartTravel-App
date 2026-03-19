import express from "express";
import {
  authenticateToken,
} from "../middleware/authMiddleware.js";

import {
  getUserProfileHandler,
  updateUserProfileHandler,
  getUserWishlistHandler,
  submitOnboardingPreferencesHandler,
} from "../controllers/userController.js";

/**
 * User routes for profile management, wishlist retrieval, and onboarding preferences.
 * @author Ethan Williamson
 */
const router = express.Router();

// GET /api/user/profile - Returns logged-in user's profile data
router.get("/profile", authenticateToken, getUserProfileHandler);

// PATCH /api/user/profile - Updates logged-in user's profile data
router.patch("/profile", authenticateToken, updateUserProfileHandler);

// GET /api/user/profile/wishlist - Returns logged-in user's wishlist
router.get("/profile/wishlist", authenticateToken, getUserWishlistHandler);

// POST /api/user/onboarding - Submits user onboarding preferences
router.post("/onboarding", authenticateToken, submitOnboardingPreferencesHandler);

export default router;