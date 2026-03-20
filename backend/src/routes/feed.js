import express from "express";
import {
  recommendedHandler,
} from "../controllers/feedController.js";
import { authenticateToken } from "../middleware/authMiddleware.js";

/**
 * Feed routes for personalized recommendations and content.
 * @author Shirley Ng Shuet Ling
 */
const router = express.Router();

// GET /api/feed/recommended - Gets initial personalized feed of recommended destinations
// POST /api/feed/recommended - Gets paginated recommendations with excluded items
router.get("/recommended", authenticateToken, recommendedHandler);
router.post("/recommended", authenticateToken, recommendedHandler);

export default router;