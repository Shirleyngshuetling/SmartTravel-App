import express from "express";
import logger from "../utils/logger.js";
// PostgreSQL client pool for database operations
import pgClient from "../clients/pgClient.js";

const router = express.Router();

/**
 * Profile image routes for uploading and retrieving user profile images.
 */

/**
 * POST /api/profile-image/upload - Uploads or updates user profile image.
 * Uses database transaction to ensure atomicity of updates.
 */
router.post("/upload", async (req, res) => {
  const { userId, image } = req.body;

  if (!userId || !image) {
    return res.status(400).json({ error: "userId and image are required" });
  }

  try {
    // Start transaction for atomic updates
    await pgClient.query('BEGIN');

    // Insert or update image data in profile_images table
    await pgClient.query(
      `
      INSERT INTO profile_images (user_id, image_data)
      VALUES ($1, $2)
      ON CONFLICT (user_id)
      DO UPDATE SET
        image_data = EXCLUDED.image_data,
        updated_at = NOW()
      `,
      [userId, image],
    );

    await pgClient.query('COMMIT');
    res.status(200).json({ message: "Profile image synced" });
  } catch (err) {
    await pgClient.query('ROLLBACK');
    logger.error("Profile image upload error", { error: err.message });
    res.status(500).json({ error: "Database sync error" });
  }
});

/**
 * GET /api/profile-image/get/:userId - Retrieves user profile image by user ID.
 */
router.get("/get/:userId", async (req, res) => {
  const { userId } = req.params;

  try {
    const query = `SELECT image_data FROM profile_images WHERE user_id = $1`;
    const result = await pgClient.query(query, [userId]);

    if (result.rows.length > 0) {
      res.status(200).json(result.rows[0]);
    } else {
      res.status(404).send("No image found for this user");
    }
  } catch (err) {
    logger.error("Profile image retrieval error", { error: err.message });
    res.status(500).send("Server error fetching image");
  }
});

export default router;