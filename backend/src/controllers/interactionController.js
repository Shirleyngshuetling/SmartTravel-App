import {
    addToWishlist,
    removeFromWishlist,
    recordViewDetails,
    recordUserEvent,
} from "../services/interactionService.js";
import logger from '../utils/logger.js';

/**
 * Adds a place to a user's wishlist.
 * @param {Object} req - Express request (expects body.place_id, optional body.note and body.user_rating)
 * @param {Object} res - Express response
 * @returns {Promise<void>} JSON success message or error response
 * @author Ethan Williamson
 */
export async function addToWishlistHandler(req, res) {
  try {
    const user_id = req.user.user_id;
    const { place_id, note, user_rating } = req.body;

    if (!user_id || !place_id) {
      return res.status(400).json({ error: "Missing user_id or place_id" });
    }

    await addToWishlist(user_id, place_id, note, user_rating);

    return res.status(200).json({ message: "Place added to wishlist" });
  } catch (err) {
    const log = (req && req.log) ? req.log : logger;
    log.error('/api/interactions/wishlist error', {
      error: err && err.message,
      stack: err && err.stack,
    });
    return res.status(500).json({ error: "Internal server error" });
  }
}

/**
 * Removes a place from a user's wishlist.
 * @param {Object} req - Express request (expects body.place_id)
 * @param {Object} res - Express response
 * @returns {Promise<void>} JSON success message or error response
 * @author Ethan Williamson
 */
export async function removeFromWishlistHandler(req, res) {
  try {
    const user_id = req.user.user_id;
    const { place_id } = req.body;

    if (!user_id || !place_id) {
      return res.status(400).json({ error: "Missing user_id or place_id" });
    }

    await removeFromWishlist(user_id, place_id);

    return res.status(200).json({ message: "Place removed from wishlist" });
  } catch (err) {
    const log = (req && req.log) ? req.log : logger;
    log.error('/api/interactions/wishlist DELETE error', {
      error: err && err.message,
      stack: err && err.stack,
    });
    return res.status(500).json({ error: "Internal server error" });
  }
}


/**
 * Records view and details events for analytics tracking.
 * @param {Object} req - Express request (expects rec_id, session_id, event, entity_type, entity_id, city_id, metrics, device, ab, surface in body)
 * @param {Object} res - Express response
 * @returns {Promise<void>} JSON success message or error response
 * @author Ethan Williamson
 */
export async function recordViewDetailsHandler(req, res) {
  try {
    const user_id = req.user.user_id;
    const {
      rec_id,
      session_id,
      event,
      entity_type,
      entity_id,
      city_id,
      metrics,
      device,
      ab,
      surface,
    } = req.body;

    if (
      !user_id
      || !rec_id
      || !session_id
      || !event
      || !entity_type
      || !entity_id
      || !city_id
      || !metrics
      || !device
      || !ab
      || !surface
    ) {
      return res.status(400).json({ error: "Missing required fields" });
    }

    await recordViewDetails(
      rec_id,
      user_id,
      session_id,
      event,
      entity_type,
      entity_id,
      city_id,
      metrics,
      device,
      ab,
      surface,
    );

    return res.status(200).json({ message: "View details recorded" });
  } catch (err) {
    const log = (req && req.log) ? req.log : logger;
    log.error('/api/interactions/view error', {
      error: err && err.message,
      stack: err && err.stack,
    });
    return res.status(500).json({ error: "Internal server error" });
  }
}

/**
 * Records user behavior events for analytics tracking.
 * Accepts the document format produced by the frontend AnalyticsService.
 * @param {Object} req - Express request (body = full event document)
 * @param {Object} res - Express response
 * @returns {Promise<void>} JSON success message or error response
 * @author Hanze Jin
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

    log.error('/api/interactions/event error', {
      error: err && err.message,
      stack: err && err.stack,
    });
    return res.status(500).json({ error: "Internal server error" });
  }
}