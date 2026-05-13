/*
    This file contains handler functions for user-related routes:

    - getUserProfileHandler,
    - updateUserProfileHandler,
    - getUserWishlistHandler,
    - submitOnboardingPreferencesHandler

*/

import {
    getUserProfile,
    updateUserProfile,
    getUserWishlist,
    submitOnboardingPreferences,
    exportUserData,
    deleteUserAccount
} from "../services/userService.js";
import { verifyUserPasswordById } from "../services/authService.js";
import logger from "../utils/logger.js";


/**
 * This function retrieves the user's profile info
 * @Author Ethan Williamson (logic)  and Elizabeth Hickmott (psyeh8 - documentation)
 */
export async function getUserProfileHandler(req, res) {
    try {
        // Extracts the user id from jwt (this was set in the authenticateToken in authMiddleware)
        const user_id = req.user.user_id;
        //Fetches the user profile from service
        const profile = await getUserProfile(user_id);
        //Returns the profile as a json
        return res.json(profile);
    } catch (err) {
        //Any errors that are unexpected will be caught and printed to console.
        console.error("/api/user/profile error:", err);
        //Additionally, will return a 500 (internal server error) flag.
        return res.status(500).json({ error: "Internal server error" });
    }
}

/**
 * Updates the user's profile with the data sent in the request body
 * @Author Ethan Williamson (logic) and Elizabeth Hickmott (psyeh8 - documentation)
 */
export async function updateUserProfileHandler(req, res) {
    try {
        const user_id = req.user.user_id; //Extracts the id from the jwt
        const updates = req.body; //extracts the updates from the request body
        const updatedProfile = await updateUserProfile(user_id, updates); //call to update the profile
        return res.json(updatedProfile); //returns profile as a json
    } catch (err) { //any errors print to console and raise a 500 (internal server error) flag.
        console.error("/api/user/profile PATCH error:", err);
        return res.status(500).json({ error: "Internal server error" });
    }
}

/**
 * This gets the user's wishlist (e.g. saved hotels)
 * @Author Ethan Williamson (logic) and Elizabeth Hickmott (psyeh8 - documentation)
 */
export async function getUserWishlistHandler(req, res) {
    try {
        const user_id = req.user.user_id; //stores the user's id from jwt
        const wishlist = await getUserWishlist(user_id); //fetches the wishlist
        return res.json(wishlist); //return wishlist as a json
    } catch (err) { //any errors print to console and raise a 500 (internal server error) flag.
        console.error("/api/user/profile/wishlist error:", err);
        return res.status(500).json({ error: "Internal server error" });
    }
}

/**
 * This handles the submission of onboarding preferences for a user.
 * @param req - the request object that contains the user info
 * @param res
 * @returns {Promise<*>}
 * @author: Ethan Williamson(logic) and Elizabeth Hickmott (psyeh8 - logic and documentation)
 */
export async function submitOnboardingPreferencesHandler(req, res) {
    try {
        const userId = req.user.user_id; //gets the user ID from the decoded jwt
        const preferences = req.body; // gets preferences sent from front end

        // Checking that preferences and preferred_categories exists
        if (
            !preferences ||
            !Array.isArray(preferences.preferred_categories)
        ) {
            return res.status(400).json({
                message: "preferred_categories must be an array"
            });
        }

        // Checking that every item in the array is a string
        for (const item of preferences.preferred_categories) {
            if (typeof item !== "string") {
                return res.status(400).json({
                    message: "All categories must be strings"
                });
            }
        }

        // Trying to block basic sql commands
        const badWords = ["DROP", "DELETE", "INSERT", "UPDATE", "--"];
        const joined = preferences.preferred_categories.join(" ").toUpperCase(); //joins all the categories into one string and make it uppercase

        for (const word of badWords) { //if the array has the "bad" words in them i.e. sql commands
            if (joined.includes(word)) {
                return res.status(400).json({
                    message: "Invalid input detected." //uh oh
                });
            }
        }

        await submitOnboardingPreferences(userId, preferences); //saves the preferences to the database

        return res.status(200).json({ //return a message of success - so everything worked!
            message: "Onboarding preferences submitted successfully"
        });
    } catch (err) { //any errors print to console and raise a 500 (internal server error) flag. .
        console.error(" /api/user/onboarding error:", err);
        return res.status(500).json({ error: "Internal server error" });
    }
}

/**
 * Returns all personal data held for the authenticated user as JSON (GDPR Art. 20).
 */
export async function exportUserDataHandler(req, res) {
    try {
        const user_id = req.user.user_id;
        const userData = await exportUserData(user_id);
        return res.json(userData);
    } catch (err) {
        logger.error("/api/user/export-data error", {
            message: err?.message,
            code: err?.code,
            stack: err?.stack,
        });
        return res.status(500).json({ error: "Internal server error" });
    }
}

/**
 * Permanently deletes the authenticated user's account and all associated data (GDPR Art. 17).
 * Requires password confirmation in the request body.
 */
export async function deleteAccountHandler(req, res) {
    try {
        const user_id = req.user.user_id;
        const { password } = req.body;
        if (!password) return res.status(400).json({ error: "Password is required" });
        const isValid = await verifyUserPasswordById(user_id, password);
        if (!isValid) return res.status(401).json({ error: "Incorrect password" });
        await deleteUserAccount(user_id);
        return res.status(200).json({ message: "Account deleted successfully" });
    } catch (err) {
        console.error("/api/user/account DELETE error:", err);
        return res.status(500).json({ error: "Internal server error" });
    }
}