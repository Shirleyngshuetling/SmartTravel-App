import express from "express";
import {
  recommendedHandler,
  trendingHandler,
} from "../controllers/feedController.js";

const router = express.Router();

// /api/feed/recommended
router.get("/recommended", recommendedHandler);

// /api/feed/trending
router.get("/trending", trendingHandler);

export default router;