import express from "express";
import { getSmartRecommendationsHandler } from "../controllers/tripbagController.js";

const router = express.Router();

/**
 * POST /api/tripbag/smart_recommend
 * Get smart recommendations based on places saved in the user's tripbag
 * @author Ethan Williamson (logic and docs) and Elizabeth Hickmott (docs)
 */
router.post("/smart_recommend", getSmartRecommendationsHandler);

export default router;
