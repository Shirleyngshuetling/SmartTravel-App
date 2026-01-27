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
 * Convert Wikimedia URLs to proxied URLs
 * @param {string} url - Image URL to normalize
 * @returns {string} Normalized image URL
 */
export const normalizeImageUrl = (url) => {
  if (!url) return '';
  
  try {
    // Convert Wikimedia URLs to use our proxy endpoint
    if (url.includes('upload.wikimedia.org')) {
      // Remove /thumb/ URLs and convert to direct links first
      let cleanUrl = url;
      if (url.includes('/thumb/')) {
        const thumbMatch = url.match(/\/wikipedia\/commons\/thumb\/([^/]+\/[^/]+\/[^/]+)\/\d+px-.+$/);
        if (thumbMatch) {
          cleanUrl = `https://upload.wikimedia.org/wikipedia/commons/${thumbMatch[1]}`;
        }
      }
      // Encode the URL to pass as query parameter
      const encodedUrl = encodeURIComponent(cleanUrl);
      // Use environment variable or default to the network IP
      const baseUrl = process.env.BACKEND_URL || 'http://10.249.94.128:5000';
      return `${baseUrl}/api/proxy/image?url=${encodedUrl}`;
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
 * Split category_type by semicolon into an array
 * @param {string|Array|null} categoryType - Category type string or array
 * @returns {Array<string>} Array of category types
 */
export const parseCategoryTypes = (categoryType) => {
  if (Array.isArray(categoryType)) return categoryType;
  
  if (categoryType && typeof categoryType === 'string') {
    return categoryType.split(';').map(cat => cat.trim()).filter(cat => cat);
  }
  
  return [];
};
