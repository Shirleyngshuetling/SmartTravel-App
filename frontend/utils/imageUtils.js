import Constants from 'expo-constants';

const API_BASE_URL = Constants.expoConfig?.extra?.backendUrl || 'http://10.249.82.158:5000';

/**
 * Resolve an image URL so it can be used as a React Native Image `uri`.
 *
 * Handles three cases:
 *  1. Relative proxy path returned by the backend ("/api/proxy/image?url=...")
 *     → prepend API_BASE_URL so the request reaches the correct host.
 *  2. Raw Wikimedia URL that slipped through without proxying
 *     (e.g. from tripbag / travelPlan endpoints that return image_urls directly)
 *     → route through the backend proxy to bypass CORS / User-Agent restrictions.
 *     Requests thumbnails instead of full-size originals to avoid timeouts.
 *  3. Any other absolute URL → return as-is.
 *
 * @param {string|null|undefined} url - Raw image URL from API response or DB
 * @returns {string|null} Fully resolved URL ready for use in <Image source={{ uri }} />
 */
export const resolveImageUrl = (url) => {
  if (!url) return null;

  // Wikimedia images are rate-limited and slow — skip them so the UI falls
  // back to a placeholder rather than blocking on a slow proxy request.
  if (url.includes('upload.wikimedia.org') || url.includes('commons.wikimedia.org')) {
    return null;
  }

  // Relative proxy path already produced by the backend
  if (url.startsWith('/api/proxy/')) {
    return `${API_BASE_URL}${url}`;
  }

  return url;
};
