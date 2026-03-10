import Constants from 'expo-constants';

const API_BASE_URL = Constants.expoConfig?.extra?.backendUrl || 'http://10.249.82.158:5000';

/**
 * Thumbnail width for Wikimedia images. Keeps downloads small and fast
 * for mobile card display (~180-400px wide).
 */
const WIKI_THUMB_WIDTH = 400;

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

  // 1. Relative proxy path already produced by the backend
  if (url.startsWith('/api/proxy/')) {
    return `${API_BASE_URL}${url}`;
  }

  // 2. Direct Wikimedia URL – proxy it through the backend as a thumbnail
  if (url.includes('upload.wikimedia.org')) {
    let cleanUrl = url;
    if (url.includes('/thumb/')) {
      // Already a thumbnail — use as-is
    } else if (url.includes('/wikipedia/commons/')) {
      // Convert original to thumbnail:
      //   .../commons/a/ab/File.jpg  →  .../commons/thumb/a/ab/File.jpg/400px-File.jpg
      const filename = url.split('/').pop();
      if (filename) {
        cleanUrl = url.replace('/wikipedia/commons/', '/wikipedia/commons/thumb/')
          + `/${WIKI_THUMB_WIDTH}px-${filename}`;
      }
    }
    return `${API_BASE_URL}/api/proxy/image?url=${encodeURIComponent(cleanUrl)}`;
  }

  if (url.includes('commons.wikimedia.org')) {
    let thumbUrl = url;
    if (url.includes('Special:FilePath') && !url.includes('width=')) {
      const separator = url.includes('?') ? '&' : '?';
      thumbUrl = `${url}${separator}width=${WIKI_THUMB_WIDTH}`;
    }
    return `${API_BASE_URL}/api/proxy/image?url=${encodeURIComponent(thumbUrl)}`;
  }

  // 3. Regular absolute URL
  return url;
};
