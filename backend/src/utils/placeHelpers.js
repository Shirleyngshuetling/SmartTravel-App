/**
 * Utility functions for normalizing and transforming place data.
 * Handles image URL conversion, price normalization, and data parsing.
 */

import logger from './logger.js';

/**
 * Normalizes price range from Google Places format to simple string.
 * @param {Object} price_range - Price range object with startPrice and endPrice
 * @returns {string} Normalized price range string
 */
export const normalizePriceRange = (price_range) => {
  if (!price_range || !price_range.startPrice || !price_range.endPrice) {
    return 'None';
  }
  return `${price_range.startPrice.units}-${price_range.endPrice.units}`;
};

export const normalizeImageUrl = (url) => {
  if (!url) return null;

  try {
    // Wikimedia images are rate-limited and slow — skip them entirely so the
    // frontend falls back to a placeholder rather than blocking on a slow proxy request.
    if (url.includes('upload.wikimedia.org') || url.includes('commons.wikimedia.org')) {
      return null;
    }

    return url;
  } catch (e) {
    logger.warn('Error normalizing URL', { error: e && e.message });
    return url;
  }
};

/**
 * Parses image URLs from various formats (string, array, JSON string).
 * Handles multiple input formats and normalizes all URLs.
 * @param {string|Array|null} imageUrls - Image URLs in various formats
 * @returns {Array<string>} Array of normalized image URLs
 */
export const parseImageUrls = (imageUrls) => {
  if (!imageUrls) return [];

  try {
    // If already an array, normalize each URL
    if (Array.isArray(imageUrls)) {
      return imageUrls.map(url => normalizeImageUrl(url)).filter(Boolean);
    }

    // If string, try to parse as JSON array first
    if (typeof imageUrls === 'string') {
      try {
        const parsed = JSON.parse(imageUrls);
        if (Array.isArray(parsed)) {
          return parsed.map(url => normalizeImageUrl(url)).filter(Boolean);
        }
      } catch {
        // Not JSON, treat as single URL string
        const normalized = normalizeImageUrl(imageUrls);
        return normalized ? [normalized] : [];
      }
    }

    return [];
  } catch (e) {
    logger.warn('Error parsing image URLs', {
      error: e && e.message,
      imageUrls,
    });
    return [];
  }
};