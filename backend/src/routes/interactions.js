import express from "express";


const router = express.Router();

// PUT /api/interactions/wishlist
router.put("/wishlist", getWishlist);

// DELETE /api/interactions/wishlist
router.delete("/wishlist", removeFromWishlist);

// PUT /api/interactions/view
router.put("/view", getViewDetails);
// PUT /api/interactions/like
router.put("/like", likeRecommendation);

// PUT /api/interactions/dislike
router.put("/dislike", dislikeRecommendation);


export default router;



/*| PUT | /api/interactions/wishlist | Adds to wishlist |
| DELETE | /api/interactions/wishlist | Remove item from a wishlist |
| PUT | /api/interactions/view | If clicked on shows how long it was viewed for |
| PUT | /api/interactions/like | Like a recommendation |
| PUT | /api/interactions/dislike | Dislike a recommendation |*/