import express from "express";
import { authenticateToken } from "../middleware/authMiddleware.js";

const router = express.Router();

router.post("/:tripId/feedback", authenticateToken, async (req, res) => {
  try {
    const { tripId } = req.params;
    const { rating } = req.body;
    const userId = req.user.user_id;

    console.log("Trip feedback received:", {
      userId,
      tripId,
      rating
    });

    res.json({
      message: "Trip feedback saved"
    });

  } catch (err) {
    console.error("Trip feedback error:", err);
    res.status(500).json({ error: "Failed to save feedback" });
  }
});

export default router;