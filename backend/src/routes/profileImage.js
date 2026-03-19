import express from "express";
import pgClient from "../clients/pgClient.js"; // Import the pool from your main index.js

const router = express.Router();

router.post("/upload", async (req, res) => {
  const { userId, image } = req.body;

  if (!userId || !image) {
    return res.status(400).json({ error: "userId and image are required" });
  }

  try {
    // Start a transaction so both updates happen together
    await pgClient.query('BEGIN');

    // Save/Update the image data in profile_images
    await pgClient.query(`
      INSERT INTO profile_images (user_id, image_data)
      VALUES ($1, $2)
      ON CONFLICT (user_id)
      DO UPDATE SET
        image_data = EXCLUDED.image_data,
        updated_at = NOW()
    `, [userId, image]);

    await pgClient.query('COMMIT');
    res.status(200).json({ message: "Profile image synced" });
  } catch (err) {
    await pgClient.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ error: "Database sync error" });
  }
});

// GET route to retrieve the image for a specific user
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
    console.error("Database error:", err);
    res.status(500).send("Server error fetching image");
  }
});
export default router;