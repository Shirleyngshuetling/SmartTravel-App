import {
    addToWishlist,
    removeFromWishlist,
} from "../services/interactionService.js";

export async function addToWishlistHandler(req, res) {
  try {
    const { user_id, place_id } = req.body;
    if (!user_id || !place_id) {
        return res.status(400).json({ error: "Missing user_id or place_id" });

    }


    await addToWishlist(user_id, place_id, note, user_rating);

    return res.status(200).json({ message: "Place added to wishlist" });

  } catch (err) {
    console.error("❌ /api/interactions/wishlist error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }

}

export async function removeFromWishlistHandler(req, res) {
  try {
    const { user_id, place_id } = req.body;
    if (!user_id || !place_id) {
      return res.status(400).json({ error: "Missing user_id or place_id" });
    }

    await removeFromWishlist(user_id, place_id);
    
    return res.status(200).json({ message: "Place removed from wishlist" });

  } catch (err) {
    console.error("❌ /api/interactions/wishlist DELETE error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
}

export async function recordViewDetailsHandler(req, res) {
  // Implementation for recording view details
}

export async function likeRecommendationHandler(req, res) {
  // Implementation for liking a recommendation
}

export async function dislikeRecommendationHandler(req, res) {
  // Implementation for disliking a recommendation
}