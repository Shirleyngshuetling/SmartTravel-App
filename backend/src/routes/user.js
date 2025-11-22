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
router.get("/profile", authenticateToken, getUserProfileHandler);

// PATCH /api/user/profile
router.patch("/profile", authenticateToken, updateUserProfileHandler);

// GET /api/user/profile/wishlist
router.get("/profile/wishlist", authenticateToken, getUserWishlistHandler);

// POST /api/user/onboarding
router.post("/onboarding", authenticateToken, submitOnboardingPreferencesHandler);

export default router;

/*
| :---- | :---- | :---- |
| GET | /api/user/profile/ | Returns profile data |
| PATCH | /api/user/profile | Update and modify profile data |
| GET | /api/user/profile/wishlist | Returns wishlist |
| POST | /api/user/onboarding | Initial tinder style preference submission |*/