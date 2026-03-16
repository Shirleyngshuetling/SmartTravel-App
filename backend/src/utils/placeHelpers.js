import logger from './logger.js';

/**
 * Normalize price range from Google Places format to simple string
 * @param {Object} price_range - Price range object with startPrice and endPrice
 * @returns {string} Normalized price range string
 */
export const normalizePriceRange = (price_range) => {
  if (!price_range || !price_range.startPrice || !price_range.endPrice) return 'None';
  return `${price_range.startPrice.units}-${price_range.endPrice.units}`;
};

/**
 * Convert Wikimedia URLs to proxied thumbnail URLs
 * Requests 400px thumbnails instead of full-size originals to avoid
 * timeouts and improve mobile load times.
 * @param {string} url - Image URL to normalize
 * @returns {string} Normalized image URL (relative proxy path)
 */
const WIKI_THUMB_WIDTH = 400;

export const normalizeImageUrl = (url) => {
  if (!url) return '';

  try {
    // Convert Wikimedia URLs to a relative proxy path.
    // Returning a relative path avoids baking a specific host IP into the URL;
    // the frontend resolveImageUrl() will prepend the correct API_BASE_URL.
    if (url.includes('upload.wikimedia.org')) {
      let cleanUrl = url;
      if (url.includes('/thumb/')) {
        // Already a thumbnail — use as-is
      } else {
        // Convert original to thumbnail:
        //   .../commons/a/ab/File.jpg  →  .../commons/thumb/a/ab/File.jpg/400px-File.jpg
        const filename = url.split('/').pop();
        if (filename && url.includes('/wikipedia/commons/')) {
          cleanUrl = url.replace('/wikipedia/commons/', '/wikipedia/commons/thumb/')
            + `/${WIKI_THUMB_WIDTH}px-${filename}`;
        }
      }
      return `/api/proxy/image?url=${encodeURIComponent(cleanUrl)}`;
    }
    if (url.includes('commons.wikimedia.org')) {
      let thumbUrl = url;
      if (url.includes('Special:FilePath') && !url.includes('width=')) {
        const separator = url.includes('?') ? '&' : '?';
        thumbUrl = `${url}${separator}width=${WIKI_THUMB_WIDTH}`;
      }
      return `/api/proxy/image?url=${encodeURIComponent(thumbUrl)}`;
    }
    return url;
  } catch (e) {
    logger.warn('Error normalizing URL', { error: e && e.message });
    return url;
  }
};

/**
 * Parse image URLs from various formats (string, array, JSON string)
 * @param {string|Array|null} imageUrls - Image URLs in various formats
 * @returns {Array<string>} Array of normalized image URLs
 */
export const parseImageUrls = (imageUrls) => {
  if (!imageUrls) return [];
  
  try {
    // If already an array
    if (Array.isArray(imageUrls)) {
      return imageUrls.map(url => normalizeImageUrl(url));
    }
    
    // If it's a string, try to parse as JSON
    if (typeof imageUrls === 'string') {
      // Try parsing as JSON array
      try {
        const parsed = JSON.parse(imageUrls);
        if (Array.isArray(parsed)) {
          return parsed.map(url => normalizeImageUrl(url));
        }
      } catch {
        // Not JSON, treat as single URL
        return [normalizeImageUrl(imageUrls)];
      }
    }
    
    return [];
  } catch (e) {
    logger.warn('Error parsing image URLs', { error: e && e.message, imageUrls });
    return [];
  }
};

/**
 * Normalize tags payload into an array
 * Accepts array payloads from PostgreSQL TEXT[] and legacy delimited strings.
 * @param {string|Array|null} tags - Tags array or legacy delimited string
 * @returns {Array<string>} Array of normalized tags
 */
export const parseTags = (tags) => {
  const normalizeLabel = (value) => {
    let text = String(value || '').trim();
    if ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'"))) {
      text = text.slice(1, -1).trim();
    }
    text = text.replace(/_/g, ' ');
    return text
      .split(/\s+/)
      .filter(Boolean)
      .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
      .join(' ');
  };

  if (Array.isArray(tags)) {
    return tags
      .map(normalizeLabel)
      .filter(Boolean);
  }

  if (tags && typeof tags === 'string') {
    return tags
      .split(/[;|,]/)
      .map(normalizeLabel)
      .filter(Boolean);
  }

  return [];
};

/**
 * Normalize cuisines payload into an array
 * Accepts array payloads from PostgreSQL TEXT[] and legacy delimited strings.
 * @param {string|Array|null} cuisines - Cuisines array or legacy delimited string
 * @returns {Array<string>} Array of normalized cuisines
 */
export const parseCuisines = (cuisines) => {
  const normalizeLabel = (value) => {
    let text = String(value || '').trim();
    if ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'"))) {
      text = text.slice(1, -1).trim();
    }
    text = text.replace(/_/g, ' ');
    return text
      .split(/\s+/)
      .filter(Boolean)
      .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
      .join(' ');
  };

  if (Array.isArray(cuisines)) {
    return cuisines
      .map(normalizeLabel)
      .filter(Boolean);
  }

  if (cuisines && typeof cuisines === 'string') {
    return cuisines
      .split(/[;|,]/)
      .map(normalizeLabel)
      .filter(Boolean);
  }

  return [];
};
