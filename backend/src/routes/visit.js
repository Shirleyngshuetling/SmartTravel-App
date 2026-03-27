import express from "express";
import { authenticateToken } from "../middleware/authMiddleware.js";
import {
    markEntryCompletedHandler,
    batchMarkCompletedHandler,
    getPlanCompletionHandler,
    reopenPlanHandler,
    createMediaPinHandler,
    getMediaPinsHandler,
    deleteMediaPinHandler,
} from "../controllers/visitController.js";

const router = express.Router();

// ─── Schedule Entry Completion ─────────────────────────────────

// PATCH /api/visit/complete/:scheduleId - Mark a single entry as completed
router.patch("/complete/:scheduleId", authenticateToken, markEntryCompletedHandler);

// POST /api/visit/complete-batch - Batch-mark entries as completed
router.post("/complete-batch", authenticateToken, batchMarkCompletedHandler);

// GET /api/visit/completion/:planId - Get completion status for a plan
router.get("/completion/:planId", authenticateToken, getPlanCompletionHandler);

// PATCH /api/visit/reopen/:planId - Reopen a completed plan (reset all completions)
router.patch("/reopen/:planId", authenticateToken, reopenPlanHandler);

// ─── Media Pins ────────────────────────────────────────────────

// POST /api/visit/media-pin - Create a media pin
router.post("/media-pin", authenticateToken, createMediaPinHandler);

// GET /api/visit/media-pins/:planId - Get all media pins for a plan
router.get("/media-pins/:planId", authenticateToken, getMediaPinsHandler);

// DELETE /api/visit/media-pin/:pinId - Delete a media pin
router.delete("/media-pin/:pinId", authenticateToken, deleteMediaPinHandler);

export default router;
