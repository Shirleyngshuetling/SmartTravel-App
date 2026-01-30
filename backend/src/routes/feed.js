import express from "express";
import {
  recommendedHandler,
  trendingHandler,
} from "../controllers/feedController.js";

/**
 * This is the feed.js.
 * @author Shirley Ng Shuet Ling (logic) and Elizabeth Hickmott (docs)
 */
const router = express.Router();

// /api/feed/recommended
router.get("/recommended", recommendedHandler); //fetches personalised list of recommended destinations

// /api/feed/trending
router.get("/trending", trendingHandler); // fetch the current trending destinations

export default router;

/*
| GET | /api/feed/recommended | Gets a personalised feed of recommended destinations/content |
| GET | /api/feed/trending    | Gets trending destinations/content across the platform        |
*/