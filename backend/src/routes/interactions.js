import express from "express";
import { authenticateToken } from "../middleware/authMiddleware.js";

import {
  addToWishlistHandler,
  recordViewDetailsHandler,
  removeFromWishlistHandler,
  recordUserEventHandler,
} from "../controllers/interactionController.js";

/**
 * User interaction routes for wishlist management and analytics tracking.
 * @author Ethan Williamson
 */
const router = express.Router();

// PUT /api/interactions/wishlist - Adds a destination to user's wishlist
router.put("/wishlist", authenticateToken, addToWishlistHandler);

// DELETE /api/interactions/wishlist - Removes a destination from user's wishlist
router.delete("/wishlist", authenticateToken, removeFromWishlistHandler);

// PUT /api/interactions/view - Records when a user views a destination
router.put("/view", authenticateToken, recordViewDetailsHandler);

// PUT /api/interactions/event - Records user behavior events for analytics
router.put("/event", authenticateToken, recordUserEventHandler);

export default router;