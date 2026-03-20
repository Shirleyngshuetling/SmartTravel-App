/**
 * @fileoverview AI Insights API Routes
 * Endpoints for getting AI-powered place insights and user feedback
 */

import express from 'express';
import logger from '../utils/logger.js';
import {
  getPlaceInsights,
  recordUserFeedback,
  getUserFeedback,
  deleteUserRating,
} from '../services/aiInsightsService.js';
import { authenticateToken } from '../middleware/authMiddleware.js';

const router = express.Router();

/**
 * @route GET /api/insights/:placeId
 * @description Get AI-generated insights for a place
 * @param {number} placeId - The place ID
 * @query {number} planId - Optional plan ID for context
 * @returns {Object} AI insights object
 * @author Shirley Ng and Elizabeth Hickmott
 */
router.get('/:placeId', authenticateToken, async (req, res) => {
  try {
    const { placeId } = req.params;
    const { planId, prediction } = req.query;
    // Hardcoded user ID since auth is not yet done
    // TODO: Update after adding authentication
    const userId = req.user.user_id;
    
    if (!placeId || isNaN(parseInt(placeId))) {
      return res.status(400).json({ error: 'Valid place ID is required' });
    }

    // Optional DeepFM prediction score (1-5 scale) passed from the feed
    const deepfmPrediction = prediction != null && !isNaN(parseFloat(prediction))
      ? parseFloat(prediction)
      : null;
    
    const insights = await getPlaceInsights(
      parseInt(placeId),
      userId,
      planId || null,
      deepfmPrediction
    );
    
    res.json(insights);
  } catch (error) {
    logger.error('Error getting place insights', { error: error.message });

    if (error.message === 'Place not found') {
      return res.status(404).json({ error: 'Place not found' });
    }

    res.status(500).json({ error: 'Failed to get place insights' });
  }
});

/**
 * @route POST /api/insights/:placeId/feedback
 * @description Record user feedback for a place
 * @param {number} placeId - The place ID
 * @body {number} preVisitInterest - Pre-visit interest rating (1-5)
 * @body {number} postVisitRating - Post-visit rating (1-5)
 * @body {string[]} feedbackTags - Quick feedback tags
 * @body {string} feedbackNotes - Optional notes
 * @author Shirley Ng and Elizabeth Hickmott
 */
router.post('/:placeId/feedback', authenticateToken, async (req, res) => {
  try {
    const { placeId } = req.params;
   
    const userId = req.user.user_id;
    
    if (!placeId || isNaN(parseInt(placeId))) {
      return res.status(400).json({ error: 'Valid place ID is required' });
    }
    
    const { preVisitInterest, postVisitRating, feedbackTags, feedbackNotes } = req.body;
    
    // Validate ratings are in range
    if (preVisitInterest && (preVisitInterest < 1 || preVisitInterest > 5)) {
      return res.status(400).json({ error: 'Pre-visit interest must be between 1 and 5' });
    }
    
    if (postVisitRating && (postVisitRating < 1 || postVisitRating > 5)) {
      return res.status(400).json({ error: 'Post-visit rating must be between 1 and 5' });
    }
    
    await recordUserFeedback(userId, parseInt(placeId), {
      pre_visit_interest: preVisitInterest,
      post_visit_rating: postVisitRating,
      feedback_tags: feedbackTags,
      feedback_notes: feedbackNotes
    });
    
    res.json({ success: true, message: 'Feedback recorded successfully' });
  } catch (error) {
    logger.error('Error recording feedback', { error: error.message });
    res.status(500).json({ error: 'Failed to record feedback' });
  }
});

/**
 * @route GET /api/insights/:placeId/feedback
 * @description Get user's existing feedback for a place
 * @param {number} placeId - The place ID
 * @returns {Object} User feedback or null
 * @author Shirley Ng and Elizabeth Hickmott
 */
router.get('/:placeId/feedback', authenticateToken, async (req, res) => {
  try {
    const { placeId } = req.params;
    
    const userId = req.user.user_id;
    
    if (!placeId || isNaN(parseInt(placeId))) {
      return res.status(400).json({ error: 'Valid place ID is required' });
    }
    
    const feedback = await getUserFeedback(userId, parseInt(placeId));
    
    res.json(feedback || { message: 'No feedback found' });
  } catch (error) {
    logger.error('Error getting feedback', { error: error.message });
    res.status(500).json({ error: 'Failed to get feedback' });
  }
});

/**
 * @route DELETE /api/insights/:placeId/feedback/rating
 * @description Clear user's pre/post visit ratings for a place
 * @param {number} placeId - The place ID
 * @author Shirley Ng and Elizabeth Hickmott
 */
router.delete('/:placeId/feedback/rating', authenticateToken, async (req, res) => {
  try {
    const { placeId } = req.params;
    const userId = req.user.user_id;

    if (!placeId || isNaN(parseInt(placeId))) {
      return res.status(400).json({ error: 'Valid place ID is required' });
    }

    const deleted = await deleteUserRating(userId, parseInt(placeId));

    if (!deleted) {
      return res.status(404).json({ error: 'No rating found to delete' });
    }

    res.json({ success: true, message: 'Ratings cleared successfully' });
  } catch (error) {
    logger.error('Error clearing rating', { error: error.message });
    res.status(500).json({ error: 'Failed to clear rating' });
  }
});

export default router;
