import express from "express";
import { pgPool } from "../index.js"; // Import the pool from your main index.js

const router = express.Router();

router.post("/upload", async (req, res) => {
  const { userId, image } = req.body;
  const imageUrl = `/api/profile-image/get/${userId}`; // The virtual path

  try {
    // Start a transaction so both updates happen together
    await pgPool.query('BEGIN');

    // 1. Save/Update the heavy image data
    await pgPool.query(`
      INSERT INTO profile_images (user_id, image_data)
      VALUES ($1, $2)
      ON CONFLICT (user_id) 
      DO UPDATE SET
        image_data = EXCLUDED.image_data,
        updated_at = NOW();
    `, [userId, image]);

    // 2. Update the reference in the users table
    await pgPool.query(`
      UPDATE users SET profile_image_url = $1 WHERE user_id = $2
    `, [imageUrl, userId]);

    await pgPool.query('COMMIT');
    res.status(200).send("Profile image synced across tables");
  } catch (err) {
    await pgPool.query('ROLLBACK');
    console.error(err);
    res.status(500).send("Database sync error");
  }
});

// GET route to retrieve the image for a specific user
router.get("/get/:userId", async (req, res) => {
  const { userId } = req.params;

  try {
    const query = `SELECT image_data FROM profile_images WHERE user_id = $1`;
    const result = await pgPool.query(query, [userId]);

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