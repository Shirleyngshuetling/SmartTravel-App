import express from "express";
import {
    authenticateToken
} from "../middleware/authMiddleware.js"; //Used to protect user routes (with JWT authentication)

import {
    getUserProfileHandler,
    updateUserProfileHandler,
    getUserWishlistHandler,
    submitOnboardingPreferencesHandler
} from "../controllers/userController.js";

/**
 * This file handles user routes such as profile management, wishlist retrieval, and onboarding preferences.
 * @author Ethan Williamson (logic and docs) and Elizabeth Hickmott (docs)
 */
const router = express.Router();

// GET /api/user/profile/
router.get("/profile", authenticateToken, getUserProfileHandler); // Returns logged-in user's profile data

// PATCH /api/user/profile
router.patch("/profile", authenticateToken, updateUserProfileHandler); // Updates and modifies the logged-in profile data

// GET /api/user/profile/wishlist
router.get("/profile/wishlist", authenticateToken, getUserWishlistHandler); //Returns the logged-in user's wishlist

// POST /api/user/onboarding
router.post("/onboarding", authenticateToken, submitOnboardingPreferencesHandler); //Initial tinder style preference submission 

// GET /api/user/details/:userId
router.get("/details/:userId", authenticateToken, getUserProfileHandler); // Fetches the full user record for a given user ID (used by PersonalSettings.js)


export default router;
/**
 * ----------------------------------------------------------------
 * | GET    | /api/user/profile            | Get logged-in user's profile           |
 * | PATCH  | /api/user/profile            | Update logged-in user's profile        |
 * | GET    | /api/user/profile/wishlist   | Retrieve logged-in user's wishlist     |
 * | POST   | /api/user/onboarding         | Submit onboarding preferences          |
 */