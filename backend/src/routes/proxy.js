import express from "express";
import axios from "axios";

const router = express.Router();

// Proxy endpoint for Wikimedia images
router.get("/image", async (req, res) => {
  try {
    const { url } = req.query;
    
    if (!url) {
      return res.status(400).json({ error: "Missing url parameter" });
    }

    // Only allow Wikimedia URLs for security
    if (!url.includes('upload.wikimedia.org')) {
      return res.status(403).json({ error: "Only Wikimedia URLs are allowed" });
    }

    // Fetch the image with proper headers
    const response = await axios.get(url, {
      responseType: 'arraybuffer',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
        'Referer': 'https://commons.wikimedia.org/',
      },
      timeout: 10000,
    });

    // Forward the content type
    const contentType = response.headers['content-type'];
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400'); // Cache for 24 hours
    
    res.send(response.data);
  } catch (error) {
    console.error('Image proxy error:', error.message);
    res.status(500).json({ error: 'Failed to fetch image' });
  }
});

export default router;
