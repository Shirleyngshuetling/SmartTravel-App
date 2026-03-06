import {
    addToWishlist,
    removeFromWishlist,
    recordViewDetails,
    recordUserEvent,
} from "../services/interactionService.js";
import logger from '../utils/logger.js';

/**
 * Add a place to a user's wishlist (tripbag) via request body.
 * @param {Object} req - Express request (expects body.user_id and body.place_id)
 * @param {Object} res - Express response
 * @returns {Promise<void>} 200 on success
 * @author Ethan Williamson (logic and documentation)
 */
export async function addToWishlistHandler(req, res) {
  try {
    const user_id = req.user.user_id;
    const { place_id } = req.body;
    if (!user_id || !place_id) {
        return res.status(400).json({ error: "Missing user_id or place_id" });
    }

    await addToWishlist(user_id, place_id, note, user_rating);

    return res.status(200).json({ message: "Place added to wishlist" });

  } catch (err) {
    const log = (req && req.log) ? req.log : logger;
    log.error('/api/interactions/wishlist error', { error: err && err.message, stack: err && err.stack });
    return res.status(500).json({ error: "Internal server error" });
  }

}

/**
 * Remove a place from a user's wishlist via request body.
 * @param {Object} req - Express request (expects body.user_id and body.place_id)
 * @param {Object} res - Express response
 * @returns {Promise<void>} 200 on success
 * @author Ethan Williamson (logic and documentation)
 */
export async function removeFromWishlistHandler(req, res) {
  try {
    const { user_id, place_id } = req.body;
    if (!user_id || !place_id) {
      return res.status(400).json({ error: "Missing user_id or place_id" });
    }

    await removeFromWishlist(user_id, place_id);
    
    return res.status(200).json({ message: "Place removed from wishlist" });

  } catch (err) {
    const log = (req && req.log) ? req.log : logger;
    log.error('/api/interactions/wishlist DELETE error', { error: err && err.message, stack: err && err.stack });
    return res.status(500).json({ error: "Internal server error" });
  }
}

/*

{
  "_id": { "$oid": "..." },         // MongoDB’s automatic document ID, unique identifier in collection
  "rec_id": "55671",                // Later to be join with Recommendation logs' rec_id to measure click success per recommendation batch or retrain DeepFM properly.
  "ts": { "$date": "2025-11-08T10:35:11Z" },    // when the action happened
  "user_id": 123,
  "session_id": "sess_9c6c...",     // which browsing session
  "event": "click",                 // "impression" | "view" | "click" | "book" | "share" // what action
  "entity_type": "destination",     // "destination" | "city" | "collection"  // what kind of thing they clicked
  "entity_id": 987,                 // dest_id from Postgres (keep numeric FK)
  "city_id": 5,                     // for easy filtering
  "context": {
    "travel_date": "2025-12-22",
    "weather": { "condition": "Clear", "temp": 21.5 },
    "events": [{ "event_id": 42, "rank": 4.8 }],
    "surface": "home_recs",        // UI surface/placement
    "rank": 2,                     // position in recommendation list shown to user
    "algo": "deepfm"
  },
  "metrics": {                      // Captures how strongly the user engaged.
    "dwell_ms": 3200,                 
    "scroll_depth": 0.75
  }, // These can become continuous feedback signals (for weighted training or implicit rating strength).
  "device": { "ua": "Chrome/141", "platform": "web" },
  "ab": { "exp": "deepfm-model-comparison", "variant": "B" } // add later for feedback training and comparison of model
}

*/

// rec_id, user_id, session_id, event, entity_type, entity_id, city_id, metrics, device, ab
// context from postgres

/**
 * Record view/details events sent in the request body.
 * @param {Object} req - Express request (expects many fields in body such as rec_id, user_id, etc.)
 * @param {Object} res - Express response
 * @returns {Promise<void>} 200 on success
 * @author Ethan Williamson (logic and documentation)
 */
export async function recordViewDetailsHandler(req, res) {
    try {
      const user_id = req.user.user_id;
      const { rec_id, session_id, event, entity_type, entity_id, city_id, metrics, device, ab, surface } = req.body;
        if (!user_id || !place_id || !view_duration || !rec_id || !session_id || !event || !entity_type || !entity_id || !city_id || !metrics || !device || !ab || !surface) {
            return res.status(400).json({ error: "Missing required fields" });
        }
        // Call service to record view details
        await recordViewDetails(rec_id, user_id, session_id, event, entity_type, entity_id, city_id, metrics, device, ab, surface );
        
        return res.status(200).json({ message: "View details recorded" });
    } catch (err) {
    const log = (req && req.log) ? req.log : logger;
    log.error('/api/interactions/view error', { error: err && err.message, stack: err && err.stack });
    return res.status(500).json({ error: "Internal server error" });
    }
}

/**
 * Unimplemented: like a recommendation.
 * @param {Object} req
 * @param {Object} res
 * @author Ethan Williamson (logic and documentation)
 */
export async function likeRecommendationHandler(req, res) {
  // Implementation for liking a recommendation
}

/**
 * Unimplemented: dislike a recommendation.
 * @param {Object} req
 * @param {Object} res
 * @author Ethan Williamson (logic and documentation)
 */
export async function dislikeRecommendationHandler(req, res) {
  // Implementation for disliking a recommendation
}

/**
 * Record a user-behaviour event (Explore page analytics) into MongoDB user_events.
 * Accepts the document format produced by the frontend AnalyticsService.
 * @param {Object} req - Express request (body = full event document)
 * @param {Object} res - Express response
 * @returns {Promise<void>} 200 on success
 */
export async function recordUserEventHandler(req, res) {
    try {
        await recordUserEvent(req.body);
        return res.status(200).json({ message: "Event recorded" });
    } catch (err) {
        const log = (req && req.log) ? req.log : logger;
        if (err.message && err.message.startsWith('Missing required fields')) {
            return res.status(400).json({ error: err.message });
        }
        if (err.message && err.message.startsWith('Invalid event type')) {
            return res.status(400).json({ error: err.message });
        }
        log.error('/api/interactions/event error', { error: err && err.message, stack: err && err.stack });
        return res.status(500).json({ error: "Internal server error" });
    }
}