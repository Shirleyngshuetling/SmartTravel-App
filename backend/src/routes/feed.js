import express from "express";
import {
  recommendedHandler,
  trendingHandler,
} from "../controllers/feedController.js";
import { authenticateToken } from "../middleware/authMiddleware.js";

/**
 * This is the feed.js.
 * @author Shirley Ng Shuet Ling (logic) and Elizabeth Hickmott (docs)
 */
const router = express.Router();

// /api/feed/recommended  (GET for first load, POST for paginated requests with large exclude_ids)
router.get("/recommended", authenticateToken, recommendedHandler);
router.post("/recommended", authenticateToken, recommendedHandler);

// /api/feed/trending
router.get("/trending", trendingHandler); // fetch the current trending destinations

export default router;

/*
| GET | /api/feed/recommended | Gets a personalised feed of recommended destinations/content |
| GET | /api/feed/trending    | Gets trending destinations/content across the platform        |
*/