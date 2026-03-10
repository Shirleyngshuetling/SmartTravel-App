/**
 * @fileoverview External search service for building deep-link URLs
 * to popular apps and search engines. Used by PlaceInsightsModal
 * to let users search for place-related content on external platforms.
 * Optimised for UK-based travellers.
 */

import { Linking } from 'react-native';

export const SEARCH_ENGINES = {
  google: {
    key: 'google',
    icon: 'logo-google',
    label: 'Google',
    color: '#4285F4',
    buildUrl: (query) =>
      `https://www.google.co.uk/search?q=${encodeURIComponent(query)}`,
  },
  youtube: {
    key: 'youtube',
    icon: 'logo-youtube',
    label: 'YouTube',
    color: '#FF0000',
    buildUrl: (query) =>
      `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
  },
  instagram: {
    key: 'instagram',
    icon: 'logo-instagram',
    label: 'Instagram',
    color: '#E1306C',
    buildUrl: (query) =>
      `https://www.instagram.com/explore/tags/${encodeURIComponent(query.replace(/\s+/g, ''))}`,
  },
  tiktok: {
    key: 'tiktok',
    icon: 'logo-tiktok',
    label: 'TikTok',
    color: '#000000',
    buildUrl: (query) =>
      `https://www.tiktok.com/search?q=${encodeURIComponent(query)}`,
  },
  tripadvisor: {
    key: 'tripadvisor',
    icon: 'star-half-outline',
    label: 'TripAdvisor',
    color: '#34E0A1',
    buildUrl: (query) =>
      `https://www.tripadvisor.co.uk/Search?q=${encodeURIComponent(query)}`,
  },
  pinterest: {
    key: 'pinterest',
    icon: 'logo-pinterest',
    label: 'Pinterest',
    color: '#E60023',
    buildUrl: (query) =>
      `https://www.pinterest.co.uk/search/pins/?q=${encodeURIComponent(query)}`,
  },
  twitter: {
    key: 'twitter',
    icon: 'logo-twitter',
    label: 'X',
    color: '#1DA1F2',
    buildUrl: (query) =>
      `https://x.com/search?q=${encodeURIComponent(query)}&src=typed_query`,
  },
};

/* Engine display order — most-used platforms first for UK travellers */
export const SEARCH_ENGINE_LIST = [
  SEARCH_ENGINES.google,
  SEARCH_ENGINES.youtube,
  SEARCH_ENGINES.instagram,
  SEARCH_ENGINES.tiktok,
  SEARCH_ENGINES.tripadvisor,
  SEARCH_ENGINES.pinterest,
  SEARCH_ENGINES.twitter,
];

/**
 * Content categories — ordered by typical traveller demand:
 *  1. Reviews    – top priority, people want opinions before visiting
 *  2. Food       – restaurants / cafés near the attraction
 *  3. Tips       – practical visitor advice (queues, tickets, best time)
 *  4. Photos     – visual inspiration
 *  5. Vlogs      – video walk-throughs / experiences
 *  6. History    – cultural / historical background
 *  7. Events     – what's on nearby
 *  8. Transport  – how to get there
 *  9. Shopping   – retail / souvenirs near the place
 * 10. Nightlife  – pubs, bars, live music (very UK-relevant)
 */
export const CONTENT_CATEGORIES = [
  'Reviews',
  'Food',
  'Tips',
  'Photos',
  'Vlogs',
  'History',
  'Events',
  'Transport',
  'Shopping',
  'Nightlife',
];

/**
 * Build a search query string for the given place and content category
 */
export function buildSearchQuery(placeName, contentCategory) {
  return `${placeName} ${contentCategory}`;
}

/**
 * Open an external search in the user's browser or app
 */
export async function openExternalSearch(engineKey, placeName, contentCategory) {
  const engine = SEARCH_ENGINES[engineKey];
  if (!engine) return;

  const query = buildSearchQuery(placeName, contentCategory);

  try {
    await Linking.openURL(engine.buildUrl(query));
  } catch (err) {
    console.error('Failed to open external search:', err);
  }
}
