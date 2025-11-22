import express from "express";
import { authenticateToken } from "../middleware/authMiddleware.js"; //Need to authenticate routes hence add this here 

import {
    getUserProfileHandler,
    updateUserProfileHandler,
    getUserWishlistHandler,
    submitOnboardingPreferencesHandler
} from "../controllers/userController.js";


const router = express.Router();

// GET /api/user/profile/
router.get("/profile", authenticateToken, getUserProfileHandler); // Returns profile data

// PATCH /api/user/profile
router.patch("/profile", authenticateToken, updateUserProfileHandler); // Update and modify profile data

// GET /api/user/profile/wishlist
router.get("/profile/wishlist", authenticateToken, getUserWishlistHandler); //Returns wishlist

// POST /api/user/onboarding
router.post("/onboarding", authenticateToken, submitOnboardingPreferencesHandler); //Initial tinder style preference submission 

export default router;
