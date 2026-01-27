import axios from "axios";
import logger from '../utils/logger.js';

/**
 * Handles proxying of Wikimedia image requests.
 * This endpoint acts as a secure proxy to fetch images from Wikimedia Commons,
 * bypassing CORS restrictions and adding proper headers for image retrieval.
 * 
 * @param {express.Request} req - Express request object
 * @param {string} req.query.url - The Wikimedia image URL to proxy
 * @param {express.Response} res - Express response object
 * @returns {Promise<void>} Sends the proxied image data or an error response
 * 
 * @throws {400} If the url parameter is missing
 * @throws {403} If the URL is not from Wikimedia
 * @throws {500} If the image fetch operation fails
 * 
 * @example
 * // Request:
 * // GET /api/proxy/image?url=https://upload.wikimedia.org/wikipedia/commons/thumb/a/a1/Example.jpg/800px-Example.jpg
 * 
 * @description
 * Security measures:
 * - Only allows URLs from upload.wikimedia.org domain
 * - Sets appropriate User-Agent and Referer headers
 * - Implements 10-second timeout for requests
 * 
 * Response headers:
 * - Content-Type: Forwarded from the original image
 * - Cache-Control: public, max-age=86400 (24 hours)
 *
 * @author Ethan Williamson (logic and documentation)
 */
export async function proxyHandler(req, res) {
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
    const log = (req && req.log) ? req.log : logger;
    log.error('Image proxy error', { error: error && error.message, stack: error && error.stack });
    res.status(500).json({ error: 'Failed to fetch image' });
  }
}
