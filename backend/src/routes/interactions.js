import express from "express";
import { authenticateToken } from "../middleware/authMiddleware.js";

import {
    addToWishlistHandler,
    likeRecommendationHandler,
    recordViewDetailsHandler,
    dislikeRecommendationHandler,
    removeFromWishlistHandler,
    recordUserEventHandler,
} from "../controllers/interactionController.js";

/**
 * This file includes the interaction routes such as wishlist management.
 * @author Ethan Williamson (logic) and Elizabeth Hickmott (docs)
 */
const router = express.Router();

// PUT /api/interactions/wishlist
router.put("/wishlist", authenticateToken, addToWishlistHandler); //Adds a destination/item to the user's wishlist.

// DELETE /api/interactions/wishlist
router.delete("/wishlist", authenticateToken, removeFromWishlistHandler); //Removes a destination/item from the user's wishlist.

// PUT /api/interactions/view
router.put("/view", authenticateToken, recordViewDetailsHandler); //Records that a user has viewed a destination/item

// PUT /api/interactions/event  — Explore-page user behaviour analytics (→ MongoDB user_events)
router.put("/event", authenticateToken, recordUserEventHandler);

// PUT /api/interactions/like
//router.put("/like", likeRecommendationHandler);
// PUT /api/interactions/dislike
//router.put("/dislike", dislikeRecommendationHandler);


export default router;



/*
| PUT | /api/interactions/wishlist | Adds to wishlist |
| DELETE | /api/interactions/wishlist | Remove item from a wishlist |
| PUT | /api/interactions/view | If clicked on shows how long it was viewed for |
| PUT | /api/interactions/like | Like a recommendation |
| PUT | /api/interactions/dislike | Dislike a recommendation |
*/