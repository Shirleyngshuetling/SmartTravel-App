/*
    getUserProfileHandler,
    updateUserProfileHandler,
    getUserWishlistHandler,
    submitOnboardingPreferencesHandler*/

import {
    getUserProfile,
    updateUserProfile,
    getUserWishlist,
    submitOnboardingPreferences
} from "../services/userService.js";

export async function getUserProfileHandler(req, res) {
    try {
        const userId = req.user.id;
        const profile = await getUserProfile(userId);
        return res.json(profile);
    } catch (err) {
        console.error("❌ /api/user/profile error:", err);
        return res.status(500).json({ error: "Internal server error" });
    }
}

export async function updateUserProfileHandler(req, res) {
    try {
        const userId = req.user.id;
        const updates = req.body;
        const updatedProfile = await updateUserProfile(userId, updates);
        return res.json(updatedProfile);
    } catch (err) {
        console.error("❌ /api/user/profile PATCH error:", err);
        return res.status(500).json({ error: "Internal server error" });
    }
}

export async function getUserWishlistHandler(req, res) {
    try {
        const userId = req.user.id;
        const wishlist = await getUserWishlist(userId);
        return res.json(wishlist);
    } catch (err) {
        console.error("❌ /api/user/profile/wishlist error:", err);
        return res.status(500).json({ error: "Internal server error" });
    }
}

export async function submitOnboardingPreferencesHandler(req, res) {
    try {
        const userId = req.user.id;
        const preferences = req.body;
        await submitOnboardingPreferences(userId, preferences);
        return res.status(200).json({ message: "Onboarding preferences submitted successfully" });
    } catch (err) {
        console.error("❌ /api/user/onboarding error:", err);
        return res.status(500).json({ error: "Internal server error" });
    }
}