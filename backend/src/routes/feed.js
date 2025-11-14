import express from "express";
import {
  recommendedHandler,
  trendingHandler,
  nearbyHandler,
} from "../controllers/feedController.js";

const router = express.Router();

router.get("/recommended", recommendedHandler);
router.get("/trending", trendingHandler);
router.get("/nearby", nearbyHandler);

export default router;