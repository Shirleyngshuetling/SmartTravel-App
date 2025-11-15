import express from "express";


const router = express.Router();

// GET /api/user/profile/
router.get("/profile", getUserProfile);

// PATCH /api/user/profile
router.patch("/profile", updateUserProfile);

// GET /api/user/profile/wishlist
router.get("/profile/wishlist", getUserWishlist);

// POST /api/user/onboarding
router.post("/onboarding", submitOnboardingPreferences);

export default router;

/*
| :---- | :---- | :---- |
| GET | /api/user/profile/ | Returns profile data |
| PATCH | /api/user/profile | Update and modify profile data |
| GET | /api/user/profile/wishlist | Returns wishlist |
| POST | /api/user/onboarding | Initial tinder style preference submission |*/