/*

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
        return res.status(500).json({ error: "Internal server error" });
    }
}

export async function updateUserProfileHandler(req, res) {
    try {
        return res.status(500).json({ error: "Internal server error" });
    }
}

export async function getUserWishlistHandler(req, res) {
    try {
        return res.status(500).json({ error: "Internal server error" });
    }
}

export async function submitOnboardingPreferencesHandler(req, res) {
    try {
        return res.status(500).json({ error: "Internal server error" });
    }
}