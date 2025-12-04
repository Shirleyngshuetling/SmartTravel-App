import {
    getUserProfile,
    updateUserProfile,
    getUserWishlist,
    submitOnboardingPreferences
} from "../services/userService.js";

/**
 * Fetch the authenticated user's profile.
 * @param {import('express').Request} req - Express request (expects req.user.id)
 * @param {import('express').Response} res - Express response
 * @returns {Promise<void>} JSON response with user profile
 */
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

/**
 * Update the authenticated user's profile.
 * @param {import('express').Request} req - Express request (expects req.user.id and body)
 * @param {import('express').Response} res - Express response
 * @returns {Promise<void>} JSON response with updated profile
 */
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

/**
 * Get the authenticated user's wishlist (tripbag).
 * @param {import('express').Request} req - Express request (expects req.user.id)
 * @param {import('express').Response} res - Express response
 * @returns {Promise<void>} JSON response with wishlist items
 */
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

/**
 * Submit onboarding preferences for the authenticated user.
 * @param {import('express').Request} req - Express request (expects req.user.id and body)
 * @param {import('express').Response} res - Express response
 * @returns {Promise<void>} 200 on success
 */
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