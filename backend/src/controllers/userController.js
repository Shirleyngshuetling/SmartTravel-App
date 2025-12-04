import {
    getUserProfile,
    updateUserProfile,
    getUserWishlist,
    submitOnboardingPreferences
} from "../services/userService.js";
import logger from '../utils/logger.js';

/**
 * Fetch the authenticated user's profile.
 * @param {Object} req - Express request (expects req.user.id)
 * @param {Object} res - Express response
 * @returns {Promise<void>} JSON response with user profile
 */
export async function getUserProfileHandler(req, res) {
    try {
        const userId = req.user.id;
        const profile = await getUserProfile(userId);
        return res.json(profile);
    } catch (err) {
        const log = (req && req.log) ? req.log : logger;
        log.error('/api/user/profile error', { error: err && err.message, stack: err && err.stack });
        return res.status(500).json({ error: "Internal server error" });
    }
}

/**
 * Update the authenticated user's profile.
 * @param {Object} req - Express request (expects req.user.id and body)
 * @param {Object} res - Express response
 * @returns {Promise<void>} JSON response with updated profile
 */
export async function updateUserProfileHandler(req, res) {
    try {
        const userId = req.user.id;
        const updates = req.body;
        const updatedProfile = await updateUserProfile(userId, updates);
        return res.json(updatedProfile);
    } catch (err) {
        const log = (req && req.log) ? req.log : logger;
        log.error('/api/user/profile PATCH error', { error: err && err.message, stack: err && err.stack });
        return res.status(500).json({ error: "Internal server error" });
    }
}

/**
 * Get the authenticated user's wishlist (tripbag).
 * @param {Object} req - Express request (expects req.user.id)
 * @param {Object} res - Express response
 * @returns {Promise<void>} JSON response with wishlist items
 */
export async function getUserWishlistHandler(req, res) {
    try {
        const userId = req.user.id;
        const wishlist = await getUserWishlist(userId);
        return res.json(wishlist);
    } catch (err) {
        const log = (req && req.log) ? req.log : logger;
        log.error('/api/user/profile/wishlist error', { error: err && err.message, stack: err && err.stack });
        return res.status(500).json({ error: "Internal server error" });
    }
}

/**
 * Submit onboarding preferences for the authenticated user.
 * @param {Object} req - Express request (expects req.user.id and body)
 * @param {Object} res - Express response
 * @returns {Promise<void>} 200 on success
 */
export async function submitOnboardingPreferencesHandler(req, res) {
    try {
        const userId = req.user.id;
        const preferences = req.body;
        await submitOnboardingPreferences(userId, preferences);
        return res.status(200).json({ message: "Onboarding preferences submitted successfully" });
    } catch (err) {
        const log = (req && req.log) ? req.log : logger;
        log.error('/api/user/onboarding error', { error: err && err.message, stack: err && err.stack });
        return res.status(500).json({ error: "Internal server error" });
    }
}