import express from "express";

import {
    addToWishlistHandler,
    likeRecommendationHandler,
    recordViewDetailsHandler,
    dislikeRecommendationHandler,
    removeFromWishlistHandler,
} from "../controllers/interactionController.js";


const router = express.Router();

// PUT /api/interactions/wishlist
router.put("/wishlist", addToWishlistHandler);
// DELETE /api/interactions/wishlist
router.delete("/wishlist", removeFromWishlistHandler);

// PUT /api/interactions/view
router.put("/view", recordViewDetailsHandler);

// PUT /api/interactions/like
//router.put("/like", likeRecommendationHandler);
// PUT /api/interactions/dislike
//router.put("/dislike", dislikeRecommendationHandler);


export default router;



/*| PUT | /api/interactions/wishlist | Adds to wishlist |
| DELETE | /api/interactions/wishlist | Remove item from a wishlist |
| PUT | /api/interactions/view | If clicked on shows how long it was viewed for |
| PUT | /api/interactions/like | Like a recommendation |
| PUT | /api/interactions/dislike | Dislike a recommendation |*/