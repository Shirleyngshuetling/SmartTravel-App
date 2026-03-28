import logger from "../utils/logger.js";
import {
    markEntryCompleted,
    batchMarkEntriesCompleted,
    getPlanCompletion,
    reopenPlan,
    createMediaPin,
    getMediaPins,
    deleteMediaPin,
} from "../services/visitService.js";

/**
 * Marks a single schedule entry as completed.
 * @param {Object} req - Express request (scheduleId in params, is_completed in body)
 * @param {Object} res - Express response
 * @returns {Promise<void|import("express").Response>} Updated entry JSON, not-found, or error response
 * @author Shirley Ng
 */
export async function markEntryCompletedHandler(req, res) {
    try {
        const { scheduleId } = req.params;
        const completed = req.body.is_completed !== false;

        const entry = await markEntryCompleted(scheduleId, completed);

        if (!entry) {
            return res.status(404).json({ error: "Schedule entry not found" });
        }

        res.status(200).json(entry);
    } catch (error) {
        logger.error("Error marking entry complete", { error: error.message });
        res.status(500).json({ error: "Failed to update completion status" });
    }
}

/**
 * Marks multiple schedule entries as completed in one call.
 * @param {Object} req - Express request (schedule_ids array in body)
 * @param {Object} res - Express response
 * @returns {Promise<void|import("express").Response>} Batch update summary JSON or error response
 * @author Shirley Ng
 */
export async function batchMarkCompletedHandler(req, res) {
    try {
        const { schedule_ids } = req.body;

        if (!schedule_ids || !Array.isArray(schedule_ids) || schedule_ids.length === 0) {
            return res.status(400).json({ error: "schedule_ids array is required" });
        }

        const entries = await batchMarkEntriesCompleted(schedule_ids);
        res.status(200).json({ updated: entries.length, entries });
    } catch (error) {
        logger.error("Error batch completing entries", { error: error.message });
        res.status(500).json({ error: "Failed to batch update completion" });
    }
}

/**
 * Retrieves completion status for all days/entries in a plan.
 * @param {Object} req - Express request (planId in params)
 * @param {Object} res - Express response
 * @returns {Promise<void|import("express").Response>} Plan completion JSON or error response
 * @author Shirley Ng
 */
export async function getPlanCompletionHandler(req, res) {
    try {
        const { planId } = req.params;

        if (!planId) {
            return res.status(400).json({ error: "planId is required" });
        }

        const completion = await getPlanCompletion(planId);
        res.status(200).json(completion);
    } catch (error) {
        logger.error("Error fetching completion status", { error: error.message });
        res.status(500).json({ error: "Failed to fetch completion status" });
    }
}

/**
 * Reopens a completed plan by resetting all entry completion flags.
 * @param {Object} req - Express request (planId in params)
 * @param {Object} res - Express response
 * @returns {Promise<void|import("express").Response>} Reset count JSON or error response
 */
export async function reopenPlanHandler(req, res) {
    try {
        const { planId } = req.params;

        if (!planId) {
            return res.status(400).json({ error: "planId is required" });
        }

        const result = await reopenPlan(planId);
        res.status(200).json(result);
    } catch (error) {
        logger.error("Error reopening plan", { error: error.message });
        res.status(500).json({ error: "Failed to reopen plan" });
    }
}

/**
 * Creates a new media pin (photo/mood/note footprint).
 * @param {Object} req - Express request (pin data in body)
 * @param {Object} res - Express response
 * @returns {Promise<void|import("express").Response>} Created media pin JSON or error response
 * @author Shirley Ng
 */
export async function createMediaPinHandler(req, res) {
    try {
        const userId = req.user.user_id;
        const { plan_id, day_index } = req.body;

        if (!plan_id || day_index === undefined) {
            return res.status(400).json({ error: "plan_id and day_index are required" });
        }

        const pin = await createMediaPin(userId, req.body);
        if (!pin) {
            return res.status(403).json({ error: "Plan not found or not owned by user" });
        }
        res.status(201).json(pin);
    } catch (error) {
        logger.error("Error creating media pin", { error: error.message });
        res.status(500).json({ error: "Failed to create media pin" });
    }
}

/**
 * Retrieves all media pins for a plan.
 * @param {Object} req - Express request (planId in params)
 * @param {Object} res - Express response
 * @returns {Promise<void|import("express").Response>} Media-pin list JSON or error response
 * @author Shirley Ng
 */
export async function getMediaPinsHandler(req, res) {
    try {
        const { planId } = req.params;

        if (!planId) {
            return res.status(400).json({ error: "planId is required" });
        }

        const pins = await getMediaPins(planId);
        res.status(200).json(pins);
    } catch (error) {
        logger.error("Error fetching media pins", { error: error.message });
        res.status(500).json({ error: "Failed to fetch media pins" });
    }
}

/**
 * Deletes a media pin by ID.
 * @param {Object} req - Express request (pinId in params)
 * @param {Object} res - Express response
 * @returns {Promise<void|import("express").Response>} Deletion confirmation JSON or error response
 * @author Shirley Ng
 */
export async function deleteMediaPinHandler(req, res) {
    try {
        const { pinId } = req.params;

        if (!pinId) {
            return res.status(400).json({ error: "pinId is required" });
        }

        const deleted = await deleteMediaPin(pinId);

        if (!deleted) {
            return res.status(404).json({ error: "Media pin not found" });
        }

        res.status(200).json({ message: "Media pin deleted" });
    } catch (error) {
        logger.error("Error deleting media pin", { error: error.message });
        res.status(500).json({ error: "Failed to delete media pin" });
    }
}
