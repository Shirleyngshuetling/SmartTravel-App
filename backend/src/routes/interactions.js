import express from "express";
import {
  addToWishlistHandler,
  removeFromWishlistHandler,
  recordViewDetailsHandler,
  recordUserEventHandler,
} from "../controllers/interactionController.js";
import { authenticateToken } from "../middleware/authMiddleware.js";

/**
 * Interaction routes for wishlist, view tracking, and user behaviour events.
 */
const router = express.Router();

// POST /api/interactions/wishlist - Add a place to the user's wishlist
router.post("/wishlist", authenticateToken, addToWishlistHandler);

// DELETE /api/interactions/wishlist - Remove a place from the user's wishlist
router.delete("/wishlist", authenticateToken, removeFromWishlistHandler);

// PUT /api/interactions/view - Record view/details analytics event
router.put("/view", authenticateToken, recordViewDetailsHandler);

// PUT /api/interactions/event - Record user behaviour analytics event (-> MongoDB user_events)
router.put("/event", authenticateToken, recordUserEventHandler);

export default router;