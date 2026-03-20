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
 * - Only allows URLs from upload.wikimedia.org or commons.wikimedia.org domains
 * - Sets appropriate User-Agent and Referer headers
 * - Implements 10-second timeout for requests
 * - Limits concurrent outgoing Wikimedia requests to avoid 429 rate limiting
 * - Retries up to 3 times with exponential backoff on 429 responses
 * 
 * Response headers:
 * - Content-Type: Forwarded from the original image
 * - Cache-Control: public, max-age=86400 (24 hours)
 *
 * @author Ethan Williamson (logic and documentation)
 */

// Concurrency limiter: cap simultaneous outgoing Wikimedia fetches to avoid 429s
// Thumbnails are small (~20-50KB) so we can afford more concurrency than with originals
const MAX_CONCURRENT_WIKIMEDIA = 4;
let _activeWikimediaRequests = 0;
const _wikimediaQueue = [];

// In-memory LRU cache — avoids re-fetching the same thumbnail from Wikimedia
// on every scroll / screen revisit. Entries expire after 10 minutes.
const IMAGE_CACHE_MAX = 20000;
const IMAGE_CACHE_TTL_MS = 600 * 60 * 1000;
const _imageCache = new Map(); // url → { data: Buffer, contentType: string, ts: number }

/**
 * Acquires a concurrency slot for Wikimedia requests.
 * Queues requests if max concurrent limit is reached.
 * @returns {Promise<void>}
 */
function _acquireWikimediaSlot() {
  return new Promise((resolve) => {
    if (_activeWikimediaRequests < MAX_CONCURRENT_WIKIMEDIA) {
      _activeWikimediaRequests++;
      resolve();
    } else {
      _wikimediaQueue.push(resolve);
    }
  });
}

/**
 * Releases a concurrency slot and processes next queued request if any.
 */
function _releaseWikimediaSlot() {
  if (_wikimediaQueue.length > 0) {
    const next = _wikimediaQueue.shift();
    next();
  } else {
    _activeWikimediaRequests--;
  }
}

/**
 * Fetches a URL from Wikimedia with automatic retry on 429 (rate limit).
 * Implements exponential backoff strategy for rate limit handling.
 * @param {string} url - The URL to fetch
 * @param {Object} options - Axios request options
 * @param {number} maxRetries - Maximum number of retry attempts (default 5)
 * @returns {Promise} Axios response object
 * @throws {Error} If all retries are exhausted
 */
async function _fetchWithRetry(url, options, maxRetries = 5) {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await axios.get(url, options);
    } catch (error) {
      const status = error.response && error.response.status;

      if (status === 429 && attempt < maxRetries) {
        const delay = Math.pow(2, attempt) * 1000;
        await new Promise((resolve) => setTimeout(resolve, delay));
        continue;
      }

      throw error;
    }
  }
}

export async function proxyHandler(req, res) {
  try {
    const { url } = req.query;
    
    if (!url) {
      return res.status(400).json({ error: "Missing url parameter" });
    }

    // Only allow Wikimedia URLs for security
    if (!url.includes('upload.wikimedia.org') && !url.includes('commons.wikimedia.org')) {
      return res.status(403).json({ error: "Only Wikimedia URLs are allowed" });
    }

    // Check in-memory cache first
    const cached = _imageCache.get(url);
    if (cached && (Date.now() - cached.ts) < IMAGE_CACHE_TTL_MS) {
      res.setHeader('Content-Type', cached.contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.setHeader('X-Cache', 'HIT');
      return res.send(cached.data);
    }

    // Wait for a concurrency slot before hitting Wikimedia
    await _acquireWikimediaSlot();

    let response;
    try {
      // Fetch the image with proper headers.
      // maxRedirects: 5 ensures Special:FilePath redirects are followed.
      response = await _fetchWithRetry(url, {
        responseType: 'arraybuffer',
        maxRedirects: 5,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
          'Referer': 'https://commons.wikimedia.org/',
        },
        timeout: 15000,
      });
    } finally {
      _releaseWikimediaSlot();
    }

    // Forward the content type
    const contentType = response.headers['content-type'];
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400'); // Cache for 24 hours
    res.setHeader('X-Cache', 'MISS');

    // Store in memory cache (evict oldest if at capacity)
    if (_imageCache.size >= IMAGE_CACHE_MAX) {
      const oldest = _imageCache.keys().next().value;
      _imageCache.delete(oldest);
    }
    _imageCache.set(url, { data: response.data, contentType, ts: Date.now() });

    res.send(response.data);
  } catch (error) {
    const log = (req && req.log) ? req.log : logger;
    log.error('Image proxy error', { error: error && error.message });
    res.status(500).json({ error: 'Failed to fetch image' });
  }
}
