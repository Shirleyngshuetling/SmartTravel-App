/**
 * @fileoverview AI Insights Service - Generates LLM-powered insights for places
 * Uses self-hosted Llama via Ollama, with permanent Postgres storage keyed by preference tag.
 */

import redisClient from '../clients/redisClient.js';
import pgClient from '../clients/pgClient.js';
import crypto from 'crypto';
import logger from '../utils/logger.js';

// Ollama configuration
const OLLAMA_URL = process.env.OLLAMA_URL || 'http://ollama:11434';
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'llama3.2';

// =============================================================================
// Category and Cuisine Classification Maps
// =============================================================================

/**
 * Maps category types to user preference categories
 * Based on actual dataset: attraction;museum, cafe;building, etc.
 */
const CATEGORY_TO_PREFERENCE = {
  // Chill Cafe preferences
  cafe: 'chill_cafe',
  coffee: 'chill_cafe',
  tea: 'chill_cafe',
  coffee_shop: 'chill_cafe',
  patisserie: 'chill_cafe',

  // Culture/Art/History preferences
  museum: 'culture',
  gallery: 'culture',
  art_gallery: 'culture',
  arts_centre: 'culture',
  library: 'culture',
  church: 'culture',
  castle: 'culture',
  archaeological_site: 'culture',
  memorial: 'culture',
  monument: 'culture',
  ruins: 'culture',
  tomb: 'culture',
  manor: 'culture',
  stately_home: 'culture',
  historical: 'culture',
  temple: 'culture',
  place_of_worship: 'culture',
  folly: 'culture',
  technical_monument: 'culture',

  // Entertainment preferences
  attraction: 'entertainment',
  amusement_arcade: 'entertainment',
  cinema: 'entertainment',
  theatre: 'entertainment',
  theme_park: 'entertainment',
  casino: 'entertainment',
  aquarium: 'entertainment',
  zoo: 'entertainment',
  playground: 'entertainment',
  sports_centre: 'entertainment',
  fitness_centre: 'entertainment',
  stadium: 'entertainment',
  swimming_pool: 'entertainment',
  golf_course: 'entertainment',

  // Nature preferences
  park: 'nature',
  garden: 'nature',
  viewpoint: 'nature',
  marina: 'nature',
  beach: 'nature',

  // Nightlife/Dining preferences
  restaurant: 'nightlife',
  bar: 'nightlife',
  pub: 'nightlife',
  nightclub: 'nightlife',
  fast_food: 'nightlife',
  ice_cream: 'nightlife',
  deli: 'nightlife',
  confectionery: 'nightlife',
  gastropub: 'nightlife',
  social_club: 'nightlife',

  // Shopping preferences
  mall: 'shopping',
  marketplace: 'shopping',
  market: 'shopping',
  gift: 'shopping',
  books: 'shopping',
  florist: 'shopping',
  cheese: 'shopping',
  wine: 'shopping',
  clothes: 'shopping',
  shoes: 'shopping',
  department_store: 'shopping',

  // Attractions preferences
  landmark: 'attractions',
  windmill: 'attractions',
  ship: 'attractions',
  locomotive: 'attractions',
  aircraft: 'attractions',
  building: 'attractions',
  townhall: 'attractions',
  courthouse: 'attractions',
  university: 'attractions',
  exhibition_centre: 'attractions',
  conference_centre: 'attractions'
};

/**
 * Maps cuisine types to descriptive categories for better matching
 */
const CUISINE_CATEGORIES = {
  // Asian cuisines
  asian: ['asian', 'asian_fusion', 'chinese', 'japanese', 'korean', 'thai', 'vietnamese', 'cantonese', 'sushi'],
  // European cuisines
  european: ['british', 'french', 'italian', 'german', 'hungarian', 'eastern_european', 'english', 'spanish'],
  // Mediterranean cuisines
  mediterranean: ['mediterranean', 'greek', 'lebanese', 'moroccan', 'persian', 'turkish'],
  // American cuisines
  american: ['burger', 'steak', 'steak_house', 'mexican', 'latin_american', 'peruvian'],
  // Quick bites
  quick_bites: ['fast_food', 'pizza', 'kebab', 'fish_and_chips', 'sandwich', 'bagel', 'donut'],
  // Fine dining
  fine_dining: ['fine_dining', 'gastropub', 'modern', 'brasserie'],
  // Cafe style
  cafe_style: ['coffee_shop', 'tea', 'cake', 'patisserie', 'danish', 'bubble_tea'],
  // Seafood
  seafood: ['seafood', 'fish_and_chips'],
  // Indian subcontinent
  indian: ['indian', 'curry']
};

/**
 * Human-readable labels for each preference tag, used in LLM prompts
 */
const PREFERENCE_TAG_LABELS = {
  chill_cafe:    'a relaxing cafe or coffee shop experience',
  culture:       'cultural, artistic, and historical interest',
  entertainment: 'fun entertainment and leisure activities',
  nature:        'nature, parks, and outdoor scenery',
  nightlife:     'dining, bars, and nightlife',
  shopping:      'shopping, markets, and retail',
  attractions:   'must-see landmarks and tourist attractions'
};

/**
 * Parse place tags into individual normalized tags
 * Handles PostgreSQL TEXT[] payloads.
 * @param {Array<string>|null} categoryInput - Tags input
 * @returns {string[]} Array of normalized tags
 */
function parseCompoundCategory(categoryInput) {
  if (Array.isArray(categoryInput)) {
    return categoryInput
      .map(tag => String(tag).toLowerCase().trim())
      .filter(tag => tag.length > 0);
  }

  return [];
}

/**
 * Parse cuisine payload into individual cuisines
 * Handles PostgreSQL TEXT[] payloads.
 * @param {Array<string>|null} cuisineInput - The cuisine payload
 * @returns {string[]} Array of individual cuisines
 */
function parseCompoundCuisine(cuisineInput) {
  if (Array.isArray(cuisineInput)) {
    return cuisineInput
      .map(c => String(c).toLowerCase().trim().replace(/\s+/g, '_'))
      .filter(c => c.length > 0);
  }

  return [];
}

/**
 * Get all preference categories that a place matches based on tags
 * @param {Array<string>|null} categoryInput - Place tags
 * @returns {Set<string>} Set of preference categories (chill_cafe, culture, entertainment, etc.)
 */
function getPreferencesFromCategory(categoryInput) {
  const categories = parseCompoundCategory(categoryInput);
  const preferences = new Set();

  for (const cat of categories) {
    if (CATEGORY_TO_PREFERENCE[cat]) {
      preferences.add(CATEGORY_TO_PREFERENCE[cat]);
    }
  }

  return preferences;
}

/**
 * Get the primary (most specific) category from place tags
 * Priority: specific venue > attraction modifier > building type
 * @param {Array<string>|null} categoryInput - Place tags input
 * @returns {string} The primary category
 */
function getPrimaryCategory(categoryInput) {
  const categories = parseCompoundCategory(categoryInput);
  if (categories.length === 0) return 'place';

  // Priority order: specific venues first
  const priorityOrder = [
    'museum', 'gallery', 'theatre', 'cinema', 'restaurant', 'cafe', 'bar', 'pub',
    'park', 'garden', 'castle', 'church', 'library', 'mall', 'marketplace',
    'zoo', 'aquarium', 'stadium', 'nightclub', 'hotel', 'hostel',
    'attraction', 'building', 'room'
  ];

  for (const priority of priorityOrder) {
    if (categories.includes(priority)) {
      return priority;
    }
  }

  return categories[0];
}

/**
 * Get human-readable category label for display
 * @param {Array<string>|null} categoryInput - Place tags input
 * @returns {string} Human-readable label
 */
function getCategoryLabel(categoryInput) {
  const primary = getPrimaryCategory(categoryInput);
  const labels = {
    museum: 'Museum',
    gallery: 'Art Gallery',
    art_gallery: 'Art Gallery',
    arts_centre: 'Arts Centre',
    theatre: 'Theatre',
    cinema: 'Cinema',
    restaurant: 'Restaurant',
    cafe: 'Café',
    bar: 'Bar',
    pub: 'Pub',
    park: 'Park',
    garden: 'Garden',
    castle: 'Castle',
    church: 'Church',
    library: 'Library',
    mall: 'Shopping Mall',
    marketplace: 'Market',
    zoo: 'Zoo',
    aquarium: 'Aquarium',
    stadium: 'Stadium',
    nightclub: 'Nightclub',
    hotel: 'Hotel',
    hostel: 'Hostel',
    attraction: 'Attraction',
    viewpoint: 'Viewpoint',
    memorial: 'Memorial',
    monument: 'Monument',
    archaeological_site: 'Archaeological Site',
    theme_park: 'Theme Park',
    fast_food: 'Fast Food',
    ice_cream: 'Ice Cream Shop'
  };
  return labels[primary] || primary.charAt(0).toUpperCase() + primary.slice(1).replace(/_/g, ' ');
}

/**
 * Determine the cuisine category for display
 * @param {string} cuisine - The compound cuisine string
 * @returns {string} Cuisine category label
 */
function getCuisineLabel(cuisine) {
  const cuisines = parseCompoundCuisine(cuisine);
  if (cuisines.length === 0) return null;

  // Find the main cuisine (first non-modifier)
  const modifiers = ['pub', 'roast', 'local', 'regional', 'mixed', 'usual_wetherspoons_selection'];
  const mainCuisine = cuisines.find(c => !modifiers.includes(c)) || cuisines[0];

  // Format for display
  return mainCuisine
    .split('_')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/**
 * Generate a context hash for cache invalidation (kept for backward compatibility)
 * @param {Object} context - Context object
 * @returns {string} MD5 hash of the context
 */
function generateContextHash(context) {
  const sortObjectKeys = (obj) => {
    if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) {
      return obj;
    }
    return Object.keys(obj)
      .sort()
      .reduce((result, key) => {
        result[key] = sortObjectKeys(obj[key]);
        return result;
      }, {});
  };

  const sortedContext = JSON.stringify(sortObjectKeys(context));
  const hash = crypto.createHash('md5').update(sortedContext).digest('hex');
  return hash;
}

/**
 * Get nearby POIs within a radius using PostGIS
 * @param {number} placeId - The place ID
 * @param {number} radiusMeters - Search radius in meters
 * @param {number} limit - Max number of results
 * @returns {Promise<Array>} Nearby places
 */
async function getNearbyPOIs(placeId, radiusMeters = 500, limit = 10) {
  const query = `
    SELECT
      p2.place_id,
      p2.place_name as name,
      p2.category,
      COALESCE(tags_agg.tags, ARRAY[]::text[]) AS tags,
      ST_Distance(
        ST_SetSRID(ST_MakePoint(p1.lon, p1.lat), 4326)::geography,
        ST_SetSRID(ST_MakePoint(p2.lon, p2.lat), 4326)::geography
      ) as distance_meters
    FROM places_of_interest p1
    JOIN places_of_interest p2 ON p1.place_id != p2.place_id
    LEFT JOIN LATERAL (
      SELECT array_agg(pt.tag_name ORDER BY pt.tag_name) AS tags
      FROM poi_tags pt
      WHERE pt.place_id = p2.place_id
    ) tags_agg ON TRUE
    WHERE p1.place_id = $1
      AND ST_DWithin(
        ST_SetSRID(ST_MakePoint(p1.lon, p1.lat), 4326)::geography,
        ST_SetSRID(ST_MakePoint(p2.lon, p2.lat), 4326)::geography,
        $2
      )
    ORDER BY distance_meters ASC
    LIMIT $3
  `;

  const result = await pgClient.query(query, [placeId, radiusMeters, limit]);
  return result.rows;
}

/**
 * Get place details from database
 * @param {number} placeId - The place ID
 * @returns {Promise<Object>} Place details
 */
async function getPlaceDetails(placeId) {
  const query = `
    SELECT
      p.place_id,
      p.place_name as name,
      p.category,
      COALESCE(tags_agg.tags, ARRAY[]::text[]) AS tags,
      COALESCE(cuisines_agg.cuisine, ARRAY[]::text[]) AS cuisine,
      p.description,
      p.lat,
      p.lon,
      p.city_id,
      p.image_urls as image_url,
      p.popularity_score
    FROM places_of_interest p
    LEFT JOIN LATERAL (
      SELECT array_agg(pt.tag_name ORDER BY pt.tag_name) AS tags
      FROM poi_tags pt
      WHERE pt.place_id = p.place_id
    ) tags_agg ON TRUE
    LEFT JOIN LATERAL (
      SELECT array_agg(pc.cuisine_name ORDER BY pc.cuisine_name) AS cuisine
      FROM poi_cuisines pc
      WHERE pc.place_id = p.place_id
    ) cuisines_agg ON TRUE
    WHERE p.place_id = $1
  `;
  const result = await pgClient.query(query, [placeId]);
  return result.rows[0];
}

/**
 * Get user's travel plan context
 * @param {number} userId - User ID
 * @param {number} planId - Plan ID (optional)
 * @returns {Promise<Object>} Plan context
 */
async function getPlanContext(userId, planId) {
  let query;
  let params;

  if (planId) {
    query = `
      SELECT
        tp.plan_id, tp.city_id, tp.start_date, tp.end_date,
        tp.wants_chill_cafe, tp.wants_dining_nightlife as wants_nightlife,
        tp.wants_art_history as wants_culture, tp.wants_entertainment,
        tp.wants_nature, tp.wants_shopping, tp.wants_attractions,
        c.city_name
      FROM travel_plans tp
      JOIN cities c ON tp.city_id = c.city_id
      WHERE tp.plan_id = $1 AND tp.user_id = $2
    `;
    params = [planId, userId];
  } else {
    query = `
      SELECT
        tp.plan_id, tp.city_id, tp.start_date, tp.end_date,
        tp.wants_chill_cafe, tp.wants_dining_nightlife as wants_nightlife,
        tp.wants_art_history as wants_culture, tp.wants_entertainment,
        tp.wants_nature, tp.wants_shopping, tp.wants_attractions,
        c.city_name
      FROM travel_plans tp
      JOIN cities c ON tp.city_id = c.city_id
      WHERE tp.user_id = $1
      ORDER BY tp.created_at DESC
      LIMIT 1
    `;
    params = [userId];
  }

  const result = await pgClient.query(query, params);
  logger.debug('Plan context query executed', {
    params,
    rowsReturned: result.rows.length,
  });
  return result.rows[0];
}

/**
 * Select the best preference tag for a given place and user context.
 * Finds the intersection of user's enabled preferences and the place's mapped categories.
 * Falls back to the place's primary mapped preference, then 'attractions'.
 * @param {Object} place - Place details (with tags)
 * @param {Object|null} planContext - User's plan context with preference booleans
 * @returns {string} One of the 7 preference tag values
 */
function selectPreferenceTag(place, planContext) {
  const placePrefs = getPreferencesFromCategory(place.tags);

  if (planContext) {
    const matches = ['chill_cafe', 'culture', 'entertainment', 'nature', 'nightlife', 'shopping', 'attractions']
      .filter(tag => planContext[`wants_${tag}`] && placePrefs.has(tag));

    if (matches.length > 0) {
      return matches[Math.floor(Math.random() * matches.length)];
    }
  }

  if (placePrefs.size > 0) return [...placePrefs][0];
  return 'attractions';
}

/**
 * Check for stored insights
 * @param {string} placeId - Place ID
 * @param {string} preferenceTag - Preference tag
 * @returns {Promise<Object|null>} Stored insights or null
 */
async function getCachedInsights(placeId, preferenceTag) {
  // Try Redis first (faster)
  const redisKey = `insights:${placeId}:tag:${preferenceTag}`;
  try {
    const cached = await redisClient.get(redisKey);
    if (cached) {
      return JSON.parse(cached);
    }
  } catch (err) {
    logger.warn('Redis lookup error', { error: err.message });
  }

  // Fall back to Postgres
  const result = await pgClient.query(
    `SELECT dynamic_tags, short_description, pro_tips, crowd_vibe_guess
     FROM ai_insights_cache
     WHERE place_id = $1 AND preference_tag = $2`,
    [placeId, preferenceTag]
  );

  if (result.rows[0]) {
    // Warm Redis
    try {
      await redisClient.set(redisKey, JSON.stringify(result.rows[0]));
    } catch (err) {
      logger.warn('Redis set error', { error: err.message });
    }
    return result.rows[0];
  }

  return null;
}

/**
 * Persist insights permanently
 * @param {string} placeId - Place ID
 * @param {string} preferenceTag - Preference tag
 * @param {Object} insights - Generated insights
 */
async function cacheInsights(placeId, preferenceTag, insights) {
  await pgClient.query(
    `INSERT INTO ai_insights_cache
       (place_id, preference_tag, dynamic_tags, short_description, pro_tips, crowd_vibe_guess)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (place_id, preference_tag) DO UPDATE SET
       dynamic_tags = EXCLUDED.dynamic_tags,
       short_description = EXCLUDED.short_description,
       pro_tips = EXCLUDED.pro_tips,
       crowd_vibe_guess = EXCLUDED.crowd_vibe_guess,
       updated_at = NOW()`,
    [placeId, preferenceTag,
     insights.dynamic_tags, insights.short_description,
     insights.pro_tips, insights.crowd_vibe_guess]
  );

  const redisKey = `insights:${placeId}:tag:${preferenceTag}`;
  try {
    await redisClient.set(redisKey, JSON.stringify(insights));
  } catch (err) {
    logger.warn('Redis set error', { error: err.message });
  }
}

/**
 * Normalise and validate an LLM response object.
 * Handles common alternative field names produced by small models.
 * Throws if required fields are still missing after normalisation.
 * @param {Object} raw - Raw parsed JSON from the LLM
 * @returns {Object} Validated insights object
 */
function normaliseOllamaResponse(raw) {
  const out = {};

  // dynamic_tags — try common aliases
  const tags = raw.dynamic_tags ?? raw.tags ?? raw.labels ?? raw.keywords;
  out.dynamic_tags = Array.isArray(tags) && tags.length > 0 ? tags.slice(0, 3) : null;

  // short_description — try common aliases
  const desc = raw.short_description ?? raw.description ?? raw.summary ?? raw.overview;
  out.short_description = typeof desc === 'string' && desc.trim() ? desc.trim().substring(0, 200) : null;

  // pro_tips — try common aliases; accept a single string too
  const tips = raw.pro_tips ?? raw.tips ?? raw.advice ?? raw.recommendations;
  if (Array.isArray(tips) && tips.length > 0) {
    out.pro_tips = tips;
  } else if (typeof tips === 'string' && tips.trim()) {
    out.pro_tips = [tips.trim()];
  } else {
    out.pro_tips = null;
  }

  // crowd_vibe_guess — try common aliases
  const vibe = raw.crowd_vibe_guess ?? raw.crowd_vibe ?? raw.vibe ?? raw.atmosphere ?? raw.crowd;
  out.crowd_vibe_guess = typeof vibe === 'string' && vibe.trim() ? vibe.trim() : null;

  // Reject if any required field is still null
  const missing = Object.entries(out)
    .filter(([, v]) => v === null)
    .map(([k]) => k);

  if (missing.length > 0) {
    throw new Error(`LLM response missing required fields: ${missing.join(', ')}`);
  }

  return out;
}

/**
 * Call Ollama API to generate LLM content, retrying up to maxAttempts times
 * if the response is missing required fields.
 * @param {string} prompt - The prompt to send
 * @param {number} maxAttempts - Max attempts before throwing (default: 3)
 * @returns {Promise<Object>} Validated insights object
 */
async function callOllama(prompt, maxAttempts = 3) {
  let lastError;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await fetch(`${OLLAMA_URL}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: OLLAMA_MODEL,
          prompt: prompt,
          stream: false,
          format: 'json',
          options: {
            temperature: 0.7,
            num_predict: 1024
          }
        })
      });

      if (!response.ok) {
        throw new Error(`Ollama API error: ${response.status}`);
      }

      const data = await response.json();
      const raw = JSON.parse(data.response);
      return normaliseOllamaResponse(raw);
    } catch (error) {
      lastError = error;
      if (attempt < maxAttempts) {
        logger.debug('Ollama attempt failed, retrying', { attempt, maxAttempts, error: error.message });
      }
    }
  }

  logger.error('Ollama failed after all attempts', { url: OLLAMA_URL, model: OLLAMA_MODEL, attempts: maxAttempts, error: lastError.message });
  throw lastError;
}

/**
 * Build fallback insights when LLM is unavailable
 * @param {Object} place - Place details
 * @param {string[]} categories - Parsed category tags
 * @param {string|null} cuisineLabel - Human-readable cuisine label
 * @param {string} categoryLabel - Human-readable category label
 * @returns {Object} Fallback insights
 */
function buildFallback(place, categories, categoryLabel) {
  const cuisines = parseCompoundCuisine(place.cuisine);
  const fallbackTags = [];

  if (categories.includes('museum')) {
    fallbackTags.push(place.popularity_score > 0.7 ? 'Cultural Highlight' : 'Hidden Gem');
    fallbackTags.push('Rainy Day Escape');
  } else if (categories.includes('gallery') || categories.includes('art_gallery')) {
    fallbackTags.push('Art Lover\'s Dream');
    fallbackTags.push('Instagram Worthy');
  } else if (categories.includes('cafe') || categories.includes('coffee_shop')) {
    fallbackTags.push('Cozy Vibes');
    fallbackTags.push(categories.includes('patisserie') ? 'Sweet Tooth Heaven' : 'Coffee Culture');
  } else if (categories.includes('restaurant')) {
    if (cuisines.includes('fine_dining')) {
      fallbackTags.push('Fine Dining Experience');
      fallbackTags.push('Special Occasion');
    } else {
      fallbackTags.push('Foodie Favorite');
      fallbackTags.push(cuisines.length > 0 ? 'Authentic Flavors' : 'Local Eats');
    }
  } else if (categories.includes('pub') || categories.includes('bar')) {
    fallbackTags.push('Local\'s Hangout');
    fallbackTags.push(categories.includes('gastropub') ? 'Elevated Pub Grub' : 'Classic Pub Vibe');
  } else if (categories.includes('park') || categories.includes('garden')) {
    fallbackTags.push('Peaceful Retreat');
    fallbackTags.push('Perfect Picnic Spot');
  } else if (categories.includes('viewpoint')) {
    fallbackTags.push('Photo Opportunity');
    fallbackTags.push('Scenic Views');
  } else if (categories.includes('theatre') || categories.includes('cinema')) {
    fallbackTags.push('Entertainment Hub');
    fallbackTags.push('Date Night Spot');
  } else if (categories.includes('castle') || categories.includes('monument')) {
    fallbackTags.push('Historic Landmark');
    fallbackTags.push('Must-See Attraction');
  } else if (categories.includes('church') || categories.includes('temple')) {
    fallbackTags.push('Architectural Beauty');
    fallbackTags.push('Historic Charm');
  } else if (categories.includes('market') || categories.includes('marketplace')) {
    fallbackTags.push('Local Flavors');
    fallbackTags.push('Authentic Experience');
  } else if (categories.includes('mall') || categories.includes('shop')) {
    fallbackTags.push('Shopping Destination');
    fallbackTags.push('Retail Therapy');
  } else if (categories.includes('zoo') || categories.includes('aquarium')) {
    fallbackTags.push('Family Favorite');
    fallbackTags.push('Educational Fun');
  } else if (categories.includes('theme_park') || categories.includes('amusement_arcade')) {
    fallbackTags.push('Thrill Seeker\'s Pick');
    fallbackTags.push('Family Fun');
  } else if (categories.includes('attraction')) {
    fallbackTags.push(place.popularity_score > 0.7 ? 'Must-See' : 'Hidden Gem');
    fallbackTags.push('Worth the Visit');
  }

  if (place.popularity_score > 0.8 && fallbackTags.length < 2) {
    fallbackTags.push('Highly Recommended');
  }

  if (cuisines.length > 0 && fallbackTags.length < 3) {
    if (cuisines.includes('italian') || cuisines.includes('italian_pizza')) {
      fallbackTags.push('Italian Classic');
    } else if (cuisines.includes('japanese') || cuisines.includes('sushi')) {
      fallbackTags.push('Japanese Cuisine');
    } else if (cuisines.includes('indian')) {
      fallbackTags.push('Spice & Flavor');
    } else if (cuisines.includes('french')) {
      fallbackTags.push('French Elegance');
    } else if (cuisines.includes('british') || cuisines.includes('pub')) {
      fallbackTags.push('British Tradition');
    } else if (cuisines.includes('asian')) {
      fallbackTags.push('Asian Fusion');
    }
  }

  const genericTags = ['Local Favorite', 'Worth Exploring', 'Great Atmosphere', 'Unique Experience'];
  while (fallbackTags.length < 3) {
    const randomTag = genericTags[fallbackTags.length % genericTags.length];
    if (!fallbackTags.includes(randomTag)) {
      fallbackTags.push(randomTag);
    }
  }

  return {
    dynamic_tags: fallbackTags.slice(0, 3),
    short_description: place.description?.substring(0, 100) || `A wonderful ${categoryLabel.toLowerCase()} worth visiting`,
    pro_tips: ['Visit during off-peak hours for a better experience'],
    crowd_vibe_guess: 'Mixed crowd, welcoming atmosphere'
  };
}

/**
 * Generate LLM content for a place focused on a single preference tag
 * @param {Object} place - Place details
 * @param {string} preferenceTag - One of the 7 preference tags
 * @param {Array} nearbyPOIs - Nearby places
 * @returns {Promise<Object>} LLM-generated insights
 */
async function generateLLMContent(place, preferenceTag, nearbyPOIs) {
  const categories = parseCompoundCategory(place.tags);
  const categoryLabel = getCategoryLabel(place.tags);
  const cuisineLabel = place.cuisine ? getCuisineLabel(place.cuisine) : null;

  const venueDesc = cuisineLabel
    ? `${categoryLabel} serving ${cuisineLabel} cuisine`
    : categoryLabel;

  const nearbyList = nearbyPOIs.slice(0, 3)
    .map(p => `${p.name} (${getCategoryLabel(p.tags)}, ${Math.round(p.distance_meters)}m)`)
    .join(', ');

  const prefLabel = PREFERENCE_TAG_LABELS[preferenceTag] || preferenceTag;

  const prompt = `You are a travel assistant. Return ONLY valid JSON, no other text.

Place: ${place.name}
Type: ${venueDesc}
Tags: ${categories.slice(0, 5).join(', ')}
${place.description ? `About: ${place.description.substring(0, 150)}` : ''}
Nearby: ${nearbyList || 'none'}
Traveller interest: ${prefLabel}

Generate insights for someone interested in ${prefLabel}. Return this exact JSON:
{
  "dynamic_tags": ["tag1", "tag2", "tag3"],
  "short_description": "One or two sentences, max 100 chars",
  "pro_tips": ["tip1", "tip2"],
  "crowd_vibe_guess": "Brief atmosphere description"
}

dynamic_tags must describe vibe/experience (e.g. "Hidden Gem", "Local Favourite", "Rainy Day Escape"), not repeat category names.`;

  return await callOllama(prompt);
}

/**
 * Calculate match score and reasons
 * @param {Object} place - Place details
 * @param {number|null} deepfmPrediction - DeepFM prediction score (1-5 scale)
 * @returns {Object} Match percentage and reasons
 */
function calculateMatchScore(place, deepfmPrediction = null) {
  // Use DeepFM prediction directly when available.
  // Formula: ((prediction - 1) / 4) * 100  →  1.0→0, 3.0→50, 5.0→100
  if (deepfmPrediction != null) {
    const score = Math.round(((Math.max(1, Math.min(5, deepfmPrediction)) - 1) / 4) * 100);
    return {
      match_percentage: score,
      match_reasons: [`Personalised score: ${score}%`]
    };
  }

  // Fallback: no DeepFM prediction available — use general popularity
  const score = place.popularity_score != null
    ? Math.round(parseFloat(place.popularity_score) * 100)
    : 50;

  return {
    match_percentage: Math.min(100, score),
    match_reasons: ['Based on general popularity']
  };
}

/**
 * Main function to get place insights
 * @param {number} placeId - Place ID
 * @param {number} userId - User ID
 * @param {number} planId - Plan ID (optional)
 * @param {number|null} deepfmPrediction - DeepFM prediction score
 * @returns {Promise<Object>} Complete insights object
 */
async function getPlaceInsights(placeId, userId, planId = null, deepfmPrediction = null) {
  const place = await getPlaceDetails(placeId);
  if (!place) {
    throw new Error('Place not found');
  }

  const planContext = userId ? await getPlanContext(userId, planId) : null;
  const preferenceTag = selectPreferenceTag(place, planContext);

  logger.debug('Selected preference tag for insights', { placeId, preferenceTag });

  const cached = await getCachedInsights(placeId, preferenceTag);
  const matchScore = calculateMatchScore(place, deepfmPrediction);

  if (cached) {
    return {
      place_id: placeId,
      place_name: place.name,
      place_category: place.tags,
      ...cached,
      ...matchScore,
      cached: true
    };
  }

  // Not yet stored — generate on-demand and persist only if Ollama succeeds
  const nearbyPOIs = await getNearbyPOIs(placeId, 500, 15);

  let llmContent;
  try {
    llmContent = await generateLLMContent(place, preferenceTag, nearbyPOIs);
    await cacheInsights(placeId, preferenceTag, llmContent);
  } catch (error) {
    logger.error('LLM generation failed, returning fallback without caching', { placeId, error: error.message });
    const categories = parseCompoundCategory(place.tags);
    const categoryLabel = getCategoryLabel(place.tags);
    llmContent = buildFallback(place, categories, categoryLabel);
  }

  return {
    place_id: placeId,
    place_name: place.name,
    place_category: place.tags,
    ...llmContent,
    ...matchScore,
    cached: false
  };
}

/**
 * Record user feedback for a place
 * @param {number} userId - User ID
 * @param {number} placeId - Place ID
 * @param {Object} feedback - Feedback data
 */
async function recordUserFeedback(userId, placeId, feedback) {
  const query = `
    INSERT INTO user_place_interactions (
      user_id, place_id, pre_visit_interest, post_visit_rating,
      feedback_tags, feedback_notes
    ) VALUES ($1, $2, $3, $4, $5, $6)
    ON CONFLICT (user_id, place_id)
    DO UPDATE SET
      pre_visit_interest = COALESCE(EXCLUDED.pre_visit_interest, user_place_interactions.pre_visit_interest),
      post_visit_rating = COALESCE(EXCLUDED.post_visit_rating, user_place_interactions.post_visit_rating),
      feedback_tags = COALESCE(EXCLUDED.feedback_tags, user_place_interactions.feedback_tags),
      feedback_notes = COALESCE(EXCLUDED.feedback_notes, user_place_interactions.feedback_notes),
      updated_at = NOW()
  `;

  await pgClient.query(query, [
    userId,
    placeId,
    feedback.pre_visit_interest || null,
    feedback.post_visit_rating || null,
    feedback.feedback_tags || null,
    feedback.feedback_notes || null
  ]);
}

/**
 * Get user's feedback for a place
 * @param {number} userId - User ID
 * @param {number} placeId - Place ID
 * @returns {Promise<Object|null>} User feedback or null
 */
async function getUserFeedback(userId, placeId) {
  const query = `
    SELECT pre_visit_interest, post_visit_rating, feedback_tags, feedback_notes
    FROM user_place_interactions
    WHERE user_id = $1 AND place_id = $2
  `;
  const result = await pgClient.query(query, [userId, placeId]);
  return result.rows[0] || null;
}

/**
 * Clear user's saved pre/post visit ratings for a place
 * @param {number} userId - User ID
 * @param {number} placeId - Place ID
 * @returns {Promise<boolean>} Whether a row was updated
 */
async function deleteUserRating(userId, placeId) {
  const query = `
    UPDATE user_place_interactions
    SET pre_visit_interest = NULL,
        pre_visit_at = NULL,
        post_visit_rating = NULL,
        post_visit_at = NULL,
        updated_at = NOW()
    WHERE user_id = $1 AND place_id = $2
  `;
  const result = await pgClient.query(query, [userId, placeId]);
  return result.rowCount > 0;
}

export {
  getPlaceInsights,
  recordUserFeedback,
  getUserFeedback,
  deleteUserRating,
  getNearbyPOIs,
  generateContextHash,
  generateLLMContent,
  cacheInsights,
  // Category/cuisine parsing utilities
  parseCompoundCategory,
  parseCompoundCuisine,
  getPrimaryCategory,
  getCategoryLabel,
  getCuisineLabel,
  getPreferencesFromCategory,
  // Classification maps
  CATEGORY_TO_PREFERENCE,
  CUISINE_CATEGORIES,
  PREFERENCE_TAG_LABELS
};
