import express from "express";
import { authenticateToken } from "../middleware/authMiddleware.js"; //Used to protect user routes (with JWT authentication)  

import {
    getUserProfileHandler,
    updateUserProfileHandler,
    getUserWishlistHandler,
    submitOnboardingPreferencesHandler
} from "../controllers/userController.js";

import {
    getUserProfileHandler,
    updateUserProfileHandler,
    getUserWishlistHandler,
    submitOnboardingPreferencesHandler
} from "../controllers/userController.js";


const router = express.Router();

// GET /api/user/profile/
router.get("/profile", authenticateToken, getUserProfileHandler); // Returns logged-in user's profile data

// PATCH /api/user/profile
router.patch("/profile", authenticateToken, updateUserProfileHandler); // Updates and modifies the logged-in profile data

// GET /api/user/profile/wishlist
router.get("/profile/wishlist", authenticateToken, getUserWishlistHandler); //Returns the logged-in user's wishlist

// POST /api/user/onboarding
router.post("/onboarding", authenticateToken, submitOnboardingPreferencesHandler); //Initial tinder style preference submission 

export default router;
