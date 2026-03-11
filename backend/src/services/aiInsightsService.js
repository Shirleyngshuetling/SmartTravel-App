/**
 * @fileoverview AI Insights Service - Generates LLM-powered insights for places
 * Uses self-hosted Llama via Ollama, with Postgres caching
 */

import redisClient from '../utils/redisClient.js';
import pgClient from '../utils/pgClient.js'
import crypto from 'crypto';

// Ollama configuration
const OLLAMA_URL = process.env.OLLAMA_URL || 'http://ollama:11434';
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'llama3.2';
const CACHE_TTL_HOURS = 24;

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
 * Parse compound category_type string into individual categories
 * Handles formats like: "attraction;museum", "cafe;building", "museum;archaeological_site"
 * @param {string} categoryType - The compound category type string
 * @returns {string[]} Array of individual category types
 */
function parseCompoundCategory(categoryType) {
  if (!categoryType || typeof categoryType !== 'string') return [];
  return categoryType
    .toLowerCase()
    .split(';')
    .map(c => c.trim())
    .filter(c => c.length > 0);
}

/**
 * Parse compound cuisine string into individual cuisines
 * Handles formats like: "burger;chicken", "french;fine_dining", "coffee_shop;pizza"
 * @param {string} cuisine - The compound cuisine string
 * @returns {string[]} Array of individual cuisines
 */
function parseCompoundCuisine(cuisine) {
  if (!cuisine || typeof cuisine !== 'string') return [];
  return cuisine
    .toLowerCase()
    .split(';')
    .map(c => c.trim().replace(/\s+/g, '_'))
    .filter(c => c.length > 0);
}

/**
 * Get all preference categories that a place matches based on its category_type
 * @param {string} categoryType - The compound category type
 * @returns {Set<string>} Set of preference categories (chill_cafe, culture, entertainment, etc.)
 */
function getPreferencesFromCategory(categoryType) {
  const categories = parseCompoundCategory(categoryType);
  const preferences = new Set();
  
  for (const cat of categories) {
    if (CATEGORY_TO_PREFERENCE[cat]) {
      preferences.add(CATEGORY_TO_PREFERENCE[cat]);
    }
  }
  
  return preferences;
}

/**
 * Get the primary (most specific) category from a compound category_type
 * Priority: specific venue > attraction modifier > building type
 * @param {string} categoryType - The compound category type
 * @returns {string} The primary category
 */
function getPrimaryCategory(categoryType) {
  const categories = parseCompoundCategory(categoryType);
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
 * @param {string} categoryType - The compound category type
 * @returns {string} Human-readable label
 */
function getCategoryLabel(categoryType) {
  const primary = getPrimaryCategory(categoryType);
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
 * Generate a context hash for cache invalidation
 * @param {Object} context - Context object containing user prefs, weather, etc.
 * @returns {string} MD5 hash of the context
 */
function generateContextHash(context) {
  // Recursively sort object keys for deterministic hashing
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
      p2.category_type,
      p2.tags,
      p2.typical_duration_minutes,
      ST_Distance(
        ST_SetSRID(ST_MakePoint(p1.lon, p1.lat), 4326)::geography,
        ST_SetSRID(ST_MakePoint(p2.lon, p2.lat), 4326)::geography
      ) as distance_meters
    FROM places_of_interest p1
    JOIN places_of_interest p2 ON p1.place_id != p2.place_id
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
      place_id, place_name as name, category, category_type, tags, description,
      typical_duration_minutes, lat, lon, city_id, image_urls as image_url,
      popularity_score
    FROM places_of_interest
    WHERE place_id = $1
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
  console.log('[AI INSIGHTS PLAN CONTEXT QUERY]');
  console.log('  Params:', params);
  console.log('  Rows returned:', result.rows.length);
  console.log('  Result:', JSON.stringify(result.rows[0], null, 2));
  return result.rows[0];
}

/**
 * Get user's scheduled items for context
 * @param {number} planId - Plan ID
 * @returns {Promise<Array>} Scheduled entries
 */
async function getScheduledItems(planId) {
  const query = `
    SELECT 
      se.place_id, p.place_name as name, p.category, p.category_type,
      td.date
    FROM schedule_entries se
    JOIN trip_days td ON se.day_id = td.day_id
    JOIN places_of_interest p ON se.place_id = p.place_id
    WHERE td.plan_id = $1
    ORDER BY td.date
  `;
  const result = await pgClient.query(query, [planId]);
  return result.rows;
}

/**
 * Check for cached insights
 * @param {number} placeId - Place ID
 * @param {string} contextHash - Context hash for cache key
 * @returns {Promise<Object|null>} Cached insights or null
 */
async function getCachedInsights(placeId, contextHash) {
  // Try Redis first (faster)
  const redisKey = `insights:${placeId}:${contextHash}`;
  try {
    const cached = await redisClient.get(redisKey);
    if (cached) {
      return JSON.parse(cached);
    }
  } catch (err) {
    console.warn('Redis cache miss or error:', err.message);
  }
  
  // Fall back to Postgres cache
  const query = `
    SELECT 
      dynamic_tags, short_description, pro_tips, perfect_for,
      perfect_pairings, must_do_move, crowd_vibe_guess,
      walkability_score, area_vibe, combine_with,
      match_percentage, match_reasons
    FROM ai_insights_cache
    WHERE place_id = $1 AND context_hash = $2 AND expires_at > NOW()
  `;
  const result = await pgClient.query(query, [placeId, contextHash]);
  
  if (result.rows[0]) {
    // Refresh Redis cache
    try {
      await redisClient.setex(redisKey, CACHE_TTL_HOURS * 3600, JSON.stringify(result.rows[0]));
    } catch (err) {
      console.warn('Redis cache set error:', err.message);
    }
    return result.rows[0];
  }
  
  return null;
}

/**
 * Save insights to cache
 * @param {number} placeId - Place ID
 * @param {string} contextHash - Context hash
 * @param {Object} insights - Generated insights
 */
async function cacheInsights(placeId, contextHash, insights) {
  // Save to Postgres
  const query = `
    INSERT INTO ai_insights_cache (
      place_id, context_hash, dynamic_tags, short_description,
      pro_tips, perfect_for, perfect_pairings, must_do_move,
      crowd_vibe_guess, walkability_score, area_vibe, combine_with,
      match_percentage, match_reasons
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
    ON CONFLICT (place_id, context_hash) 
    DO UPDATE SET
      dynamic_tags = EXCLUDED.dynamic_tags,
      short_description = EXCLUDED.short_description,
      pro_tips = EXCLUDED.pro_tips,
      perfect_for = EXCLUDED.perfect_for,
      perfect_pairings = EXCLUDED.perfect_pairings,
      must_do_move = EXCLUDED.must_do_move,
      crowd_vibe_guess = EXCLUDED.crowd_vibe_guess,
      walkability_score = EXCLUDED.walkability_score,
      area_vibe = EXCLUDED.area_vibe,
      combine_with = EXCLUDED.combine_with,
      match_percentage = EXCLUDED.match_percentage,
      match_reasons = EXCLUDED.match_reasons,
      expires_at = NOW() + INTERVAL '${CACHE_TTL_HOURS} hours',
      updated_at = NOW()
  `;
  
  await pgClient.query(query, [
    placeId, contextHash,
    insights.dynamic_tags,
    insights.short_description,
    insights.pro_tips,
    insights.perfect_for,
    insights.perfect_pairings,
    insights.must_do_move,
    insights.crowd_vibe_guess,
    insights.walkability_score,
    insights.area_vibe,
    JSON.stringify(insights.combine_with),
    insights.match_percentage,
    insights.match_reasons
  ]);
  
  // Also cache in Redis
  const redisKey = `insights:${placeId}:${contextHash}`;
  try {
    await redisClient.setex(redisKey, CACHE_TTL_HOURS * 3600, JSON.stringify(insights));
  } catch (err) {
    console.warn('Redis cache set error:', err.message);
  }
}

/**
 * Call Ollama API to generate LLM content
 * @param {string} prompt - The prompt to send
 * @returns {Promise<Object>} Parsed JSON response
 */
async function callOllama(prompt) {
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
    return JSON.parse(data.response);
  } catch (error) {
    console.error('Ollama call failed:', error);
    throw error;
  }
}

/**
 * Generate LLM content for a place
 * @param {Object} place - Place details
 * @param {Object} context - User and plan context
 * @param {Array} nearbyPOIs - Nearby places
 * @returns {Promise<Object>} LLM-generated insights
 */
async function generateLLMContent(place, context, nearbyPOIs) {
  // Parse compound categories and cuisines for better LLM context
  const categories = parseCompoundCategory(place.category_type);
  const primaryCategory = getPrimaryCategory(place.category_type);
  const categoryLabel = getCategoryLabel(place.category_type);
  const cuisineLabel = place.cuisine ? getCuisineLabel(place.cuisine) : null;
  const cuisines = parseCompoundCuisine(place.cuisine);
  
  // Build venue type description
  let venueTypeDesc = categoryLabel;
  if (categories.length > 1) {
    venueTypeDesc = `${categoryLabel} (also: ${categories.filter(c => c !== primaryCategory).join(', ')})`;
  }
  if (cuisineLabel) {
    venueTypeDesc += ` serving ${cuisineLabel} cuisine`;
  }
  
  const prompt = `You are a travel assistant generating insights for a place. Return ONLY valid JSON.

Place Information:
- Name: ${place.name}
- Venue Type: ${venueTypeDesc}
- Primary Category: ${primaryCategory}
- All Categories: ${categories.join(', ')}
${cuisines.length > 0 ? `- Cuisine Types: ${cuisines.join(', ')}` : ''}
- Description: ${place.description || 'No description available'}
- Tags: ${(place.tags || []).join(', ')}
- Typical Duration: ${place.typical_duration_minutes || 60} minutes

User Preferences:
${context?.wants_chill_cafe ? '- Enjoys chill cafes and coffee spots' : ''}
${context?.wants_culture ? '- Interested in culture, art, and history' : ''}
${context?.wants_entertainment ? '- Likes entertainment and fun activities' : ''}
${context?.wants_nature ? '- Loves nature, parks, and scenic views' : ''}
${context?.wants_nightlife ? '- Enjoys nightlife, dining, and restaurants' : ''}
${context?.wants_shopping ? '- Interested in shopping and markets' : ''}
${context?.wants_attractions ? '- Looking for must-see attractions and landmarks' : ''}

Nearby Places (for pairing suggestions):
${nearbyPOIs.slice(0, 5).map(p => {
  const nearbyLabel = getCategoryLabel(p.category_type);
  return `- ${p.name} (${nearbyLabel}, ${Math.round(p.distance_meters)}m away)`;
}).join('\n')}

Based on the venue type and user preferences, generate insights in this exact JSON format:
{
  "dynamic_tags": ["tag1", "tag2", "tag3"],
  "short_description": "A catchy 1-2 sentence description (max 100 chars)",
  "pro_tips": ["tip1", "tip2"],
  "perfect_for": ["type of traveler 1", "type of traveler 2"],
  "perfect_pairings": "Suggested food/drink pairing based on venue type",
  "must_do_move": "One signature thing to do here",
  "crowd_vibe_guess": "Expected crowd type and vibe"
}

IMPORTANT - Dynamic Tags Guidelines:
- Create 3 engaging, contextual tags that describe the vibe/experience (NOT just category names)
- Examples of GOOD tags: "Hidden Gem", "Family Favorite", "Rainy Day Escape", "Instagram Worthy", "Local's Pick", "Historic Charm", "Foodie Heaven", "Budget Friendly", "Date Night Spot", "Weekend Vibes", "Cultural Deep Dive", "Peaceful Retreat"
- Examples of BAD tags: "pub", "museum", "restaurant", "cafe" (don't just repeat category types!)
- Consider: popularity, atmosphere, typical visitors, time of day, weather suitability, price point
- Match tags to user preferences when relevant

${cuisineLabel ? `Since this is a ${cuisineLabel} venue, make the food pairing and tips relevant to that cuisine.` : ''}
${categories.includes('museum') || categories.includes('gallery') ? 'Focus tips on best times to visit and must-see exhibits. Tags might include "Art Lover\'s Dream" or "Rainy Day Escape".' : ''}
${categories.includes('pub') || categories.includes('bar') ? 'Include tips about atmosphere and signature drinks. Tags might include "Local\'s Hangout" or "After Work Spot".' : ''}
${categories.includes('park') || categories.includes('garden') ? 'Tags might include "Peaceful Oasis" or "Perfect Picnic Spot".' : ''}
${categories.includes('restaurant') ? 'Tags might include "Foodie Favorite" or "Date Night Spot".' : ''}

Return ONLY the JSON object, no other text.`;

  try {
    return await callOllama(prompt);
  } catch (error) {
    // Return fallback content if LLM fails - now with better category handling
    console.error('LLM generation failed, using fallback:', error);
    
    // Generate creative fallback tags based on venue characteristics
    const fallbackTags = [];
    
    // Category-based contextual tags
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
    
    // Add popularity-based tag if high rated and not already 2 tags
    if (place.popularity_score > 0.8 && fallbackTags.length < 2) {
      fallbackTags.push('Highly Recommended');
    }
    
    // Add cuisine-specific tags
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
    
    // Ensure we have at least 3 tags with generic contextual options
    const genericTags = ['Local Favorite', 'Worth Exploring', 'Great Atmosphere', 'Unique Experience'];
    while (fallbackTags.length < 3) {
      const randomTag = genericTags[fallbackTags.length % genericTags.length];
      if (!fallbackTags.includes(randomTag)) {
        fallbackTags.push(randomTag);
      }
    }
    
    // Generate cuisine-aware pairings
    let pairingsSuggestion = 'Try local specialties nearby';
    if (cuisines.includes('italian') || cuisines.includes('italian_pizza')) {
      pairingsSuggestion = 'Pair with a classic Italian wine or espresso';
    } else if (cuisines.includes('british') || cuisines.includes('pub')) {
      pairingsSuggestion = 'Enjoy with a pint of local ale';
    } else if (cuisines.includes('japanese') || cuisines.includes('sushi')) {
      pairingsSuggestion = 'Try sake or Japanese green tea';
    } else if (cuisines.includes('indian')) {
      pairingsSuggestion = 'Complement with mango lassi or masala chai';
    } else if (cuisines.includes('french')) {
      pairingsSuggestion = 'Pair with French wine or a café crème';
    } else if (cuisines.includes('coffee_shop') || cuisines.includes('tea')) {
      pairingsSuggestion = 'Try their signature specialty drinks';
    }
    
    return {
      dynamic_tags: fallbackTags.slice(0, 3),
      short_description: place.description?.substring(0, 100) || `A wonderful ${categoryLabel.toLowerCase()} worth visiting`,
      pro_tips: ['Visit during off-peak hours for a better experience', `Allow ${place.typical_duration_minutes || 60} minutes to fully enjoy`],
      perfect_for: ['Curious travelers', categories.includes('museum') ? 'History buffs' : 'Adventure seekers'],
      perfect_pairings: pairingsSuggestion,
      must_do_move: `Experience the best of this ${categoryLabel.toLowerCase()}`,
      crowd_vibe_guess: 'Mixed crowd, welcoming atmosphere'
    };
  }
}

/**
 * Compute heuristic-based insights (walkability, combine-with)
 * @param {Object} place - Place details
 * @param {Array} nearbyPOIs - Nearby places
 * @param {Array} scheduledItems - Already scheduled items
 * @returns {Object} Heuristic insights
 */
function computeHeuristicInsights(place, nearbyPOIs, scheduledItems = []) {
  // Calculate walkability score based on nearby POIs (1-100)
  const walkablePOIs = nearbyPOIs.filter(p => p.distance_meters <= 300);
  const nearbyCount = nearbyPOIs.length;
  const walkableCount = walkablePOIs.length;
  
  let walkabilityScore;
  if (walkableCount >= 5) {
    walkabilityScore = 90;  // excellent
  } else if (walkableCount >= 3) {
    walkabilityScore = 75;  // good
  } else if (nearbyCount >= 3) {
    walkabilityScore = 50;  // moderate
  } else {
    walkabilityScore = 25;  // limited
  }
  
  // Determine area vibe based on nearby categories (handle compound categories)
  const categoryCount = {};
  nearbyPOIs.forEach(p => {
    const primaryCat = getPrimaryCategory(p.category_type);
    categoryCount[primaryCat] = (categoryCount[primaryCat] || 0) + 1;
  });
  
  const dominantCategory = Object.entries(categoryCount)
    .sort((a, b) => b[1] - a[1])[0];
  
  let areaVibe = 'diverse neighborhood';
  if (dominantCategory) {
    const vibeMap = {
      'restaurant': 'foodie district',
      'cafe': 'trendy cafe area',
      'museum': 'cultural quarter',
      'gallery': 'arts district',
      'park': 'green oasis',
      'garden': 'green oasis',
      'bar': 'nightlife hub',
      'pub': 'classic pub area',
      'nightclub': 'entertainment district',
      'shop': 'shopping district',
      'mall': 'shopping district',
      'marketplace': 'bustling market area',
      'market': 'bustling market area',
      'church': 'historic quarter',
      'castle': 'historic quarter',
      'memorial': 'historic quarter',
      'theatre': 'theatre district',
      'cinema': 'entertainment zone',
      'hotel': 'tourist area',
      'attraction': 'tourist hotspot',
      'viewpoint': 'scenic area'
    };
    areaVibe = vibeMap[dominantCategory[0]] || 'diverse neighborhood';
  }
  
  // Generate combine-with suggestions using primary categories
  const combineWith = [];
  const scheduledPlaceIds = new Set(scheduledItems.map(s => s.place_id));
  
  // Find complementary nearby places not already scheduled
  const complementaryPOIs = nearbyPOIs
    .filter(p => !scheduledPlaceIds.has(p.place_id))
    .filter(p => p.distance_meters <= 400);
  
  // Suggest different primary category types for variety
  const usedPrimaryCategories = new Set();
  const currentPlacePrimary = getPrimaryCategory(place.category_type);
  
  for (const poi of complementaryPOIs) {
    const poiPrimaryCategory = getPrimaryCategory(poi.category_type);
    const poiCategoryLabel = getCategoryLabel(poi.category_type);
    
    // Skip if we've already suggested this primary category type
    // or if it's the same as the current place
    if (usedPrimaryCategories.has(poiPrimaryCategory) || 
        poiPrimaryCategory === currentPlacePrimary ||
        combineWith.length >= 3) {
      continue;
    }
    
    const totalTime = (place.typical_duration_minutes || 60) + (poi.typical_duration_minutes || 60);
    const walkTime = Math.round(poi.distance_meters / 80); // ~80m/min walking speed
    
    // Generate a contextual reason based on category
    let reason;
    if (['restaurant', 'cafe', 'pub', 'bar'].includes(poiPrimaryCategory)) {
      reason = `Perfect for a ${poiCategoryLabel.toLowerCase()} break, just ${walkTime} min walk`;
    } else if (['museum', 'gallery', 'castle'].includes(poiPrimaryCategory)) {
      reason = `Continue exploring at this ${poiCategoryLabel.toLowerCase()}, ${walkTime} min away`;
    } else if (['park', 'garden', 'viewpoint'].includes(poiPrimaryCategory)) {
      reason = `Unwind at this ${poiCategoryLabel.toLowerCase()}, ${walkTime} min walk`;
    } else if (['shop', 'mall', 'marketplace'].includes(poiPrimaryCategory)) {
      reason = `Great ${poiCategoryLabel.toLowerCase()} nearby, ${walkTime} min walk`;
    } else {
      reason = `Worth visiting ${poiCategoryLabel.toLowerCase()}, just ${walkTime} min away`;
    }

    combineWith.push({
      place_id: poi.place_id,
      name: poi.name,
      category: poiCategoryLabel,
      primary_category: poiPrimaryCategory,
      distance_meters: Math.round(poi.distance_meters),
      walk_time_minutes: walkTime,
      combined_duration_minutes: totalTime,
      reason: reason
    });
    usedPrimaryCategories.add(poiPrimaryCategory);
  }
  
  return {
    walkability_score: walkabilityScore,
    area_vibe: areaVibe,
    combine_with: combineWith
  };
}

/**
 * Calculate match score and reasons
 * Handles compound category_types (e.g., "attraction;museum") and cuisines (e.g., "french;fine_dining")
 * @param {Object} place - Place details
 * @param {Object} planContext - User's plan context with preferences
 * @returns {Object} Match percentage and reasons
 */
function calculateMatchScore(place, planContext, deepfmPrediction = null) {
  // Convert DeepFM prediction (1-5) to a 0-100 base score if available.
  // Formula: ((prediction - 1) / 4) * 100  →  1.0→0, 3.0→50, 5.0→100
  const baseScore = deepfmPrediction != null
    ? Math.round(((Math.max(1, Math.min(5, deepfmPrediction)) - 1) / 4) * 100)
    : 50;

  if (!planContext) {
    return {
      match_percentage: Math.min(100, baseScore),
      match_reasons: [deepfmPrediction != null ? `Personalised score: ${baseScore}%` : 'Based on general popularity']
    };
  }
  
  const reasons = [];
  let score = baseScore; // Base score from DeepFM or default 50
  
  // Parse compound tags (tags already come as array from DB, may include cuisine types)
  const placeTags = (place.tags || []).map(t => String(t).toLowerCase());
  
  // Parse compound category_type (e.g., "attraction;museum;building")
  const placeCategories = parseCompoundCategory(place.category_type);
  const placePreferences = getPreferencesFromCategory(place.category_type);
  
  // Parse cuisine if available (e.g., "french;fine_dining")
  const placeCuisines = parseCompoundCuisine(place.cuisine);
  
  // Get primary category for descriptive reasons
  const primaryCategory = getPrimaryCategory(place.category_type);
  const categoryLabel = getCategoryLabel(place.category_type);
  
  // ==========================================================================
  // Check preference matches based on actual travel_plans columns
  // ==========================================================================
  
  // CHILL CAFE preference
  if (planContext.wants_chill_cafe) {
    const cafeCategories = ['cafe', 'coffee', 'tea', 'patisserie', 'coffee_shop'];
    const cafeCuisines = ['coffee_shop', 'tea', 'cake', 'danish', 'bubble_tea', 'patisserie'];
    
    if (placeCategories.some(c => cafeCategories.includes(c)) ||
        placeTags.some(t => cafeCategories.includes(t)) ||
        placeCuisines.some(c => cafeCuisines.includes(c)) ||
        placePreferences.has('chill_cafe')) {
      score += 15;
      if (placeCuisines.length > 0) {
        const cuisineLabel = getCuisineLabel(place.cuisine);
        reasons.push(`Perfect ${cuisineLabel || 'café'} for your chill mood`);
      } else {
        reasons.push('Perfect spot for your chill café mood');
      }
    }
  }
  
  // CULTURE/ART/HISTORY preference (maps from wants_art_history)
  if (planContext.wants_culture) {
    const cultureCategories = [
      'museum', 'gallery', 'art_gallery', 'arts_centre', 'library', 'church',
      'castle', 'archaeological_site', 'memorial', 'monument', 'ruins', 'tomb',
      'manor', 'stately_home', 'temple', 'place_of_worship', 'folly', 'historical'
    ];
    
    if (placeCategories.some(c => cultureCategories.includes(c)) ||
        placeTags.some(t => ['culture', 'history', 'art', 'heritage', 'historic'].includes(t)) ||
        placePreferences.has('culture')) {
      score += 15;
      reasons.push(`${categoryLabel} - great for cultural exploration`);
    }
  }
  
  // ENTERTAINMENT preference
  if (planContext.wants_entertainment) {
    const entertainmentCategories = [
      'attraction', 'amusement_arcade', 'cinema', 'theatre', 'theme_park',
      'casino', 'aquarium', 'zoo', 'playground', 'sports_centre', 'fitness_centre',
      'stadium', 'swimming_pool', 'golf_course'
    ];
    
    if (placeCategories.some(c => entertainmentCategories.includes(c)) ||
        placeTags.some(t => ['entertainment', 'fun', 'activity', 'attraction', 'family'].includes(t)) ||
        placePreferences.has('entertainment')) {
      score += 15;
      reasons.push(`Fun ${categoryLabel.toLowerCase()} for entertainment`);
    }
  }
  
  // NATURE preference
  if (planContext.wants_nature) {
    const natureCategories = ['park', 'garden', 'viewpoint', 'marina', 'beach'];
    
    if (placeCategories.some(c => natureCategories.includes(c)) ||
        placeTags.some(t => ['nature', 'green', 'scenic', 'outdoor', 'landscape'].includes(t)) ||
        placePreferences.has('nature')) {
      score += 15;
      reasons.push('Nature lover\'s pick');
    }
  }
  
  // DINING & NIGHTLIFE preference (maps from wants_dining_nightlife)
  if (planContext.wants_nightlife) {
    const nightlifeCategories = [
      'restaurant', 'bar', 'pub', 'nightclub', 'fast_food', 'ice_cream',
      'deli', 'confectionery', 'gastropub', 'social_club'
    ];
    
    // Check if it's a dining venue
    const isDiningVenue = placeCategories.some(c => nightlifeCategories.includes(c)) ||
        placePreferences.has('nightlife');
    
    // Check cuisine matches for better scoring
    const hasCuisine = placeCuisines.length > 0;
    
    if (isDiningVenue || hasCuisine) {
      score += 15;
      if (hasCuisine) {
        const cuisineLabel = getCuisineLabel(place.cuisine);
        // Special handling for fine dining
        if (placeCuisines.includes('fine_dining') || placeCuisines.includes('gastropub')) {
          reasons.push(`${cuisineLabel} fine dining experience`);
        } else if (placeCuisines.includes('pub') || placeCategories.includes('pub')) {
          reasons.push(`Classic ${cuisineLabel || 'British'} pub`);
        } else {
          reasons.push(`Great ${cuisineLabel} dining option`);
        }
      } else if (placeCategories.includes('bar') || placeCategories.includes('nightclub')) {
        reasons.push('Great for nightlife');
      } else {
        reasons.push('Great dining spot');
      }
    }
  }
  
  // SHOPPING preference
  if (planContext.wants_shopping) {
    const shoppingCategories = [
      'mall', 'marketplace', 'market', 'gift', 'books', 'florist', 'cheese',
      'wine', 'clothes', 'shoes', 'department_store', 'shop'
    ];
    
    if (placeCategories.some(c => shoppingCategories.includes(c)) ||
        placeTags.some(t => ['shopping', 'boutique', 'retail'].includes(t)) ||
        placePreferences.has('shopping')) {
      score += 15;
      reasons.push(`${categoryLabel} - shopping opportunity`);
    }
  }
  
  // ATTRACTIONS preference
  if (planContext.wants_attractions) {
    const attractionCategories = [
      'attraction', 'landmark', 'windmill', 'ship', 'locomotive', 'aircraft',
      'townhall', 'university', 'exhibition_centre', 'viewpoint'
    ];
    
    if (placeCategories.some(c => attractionCategories.includes(c)) ||
        placeTags.some(t => ['landmark', 'popular', 'must-see', 'iconic'].includes(t)) ||
        placePreferences.has('attractions')) {
      score += 15;
      reasons.push(`Must-see ${categoryLabel.toLowerCase()}`);
    }
  }
  
  // ==========================================================================
  // Bonus scoring
  // ==========================================================================
  
  // Popularity bonus
  if (place.popularity_score > 0.8) {
    score += 5;
    reasons.push('Highly rated by visitors');
  } else if (place.popularity_score > 0.6) {
    score += 3;
  }
  
  // Cuisine variety bonus - places with interesting cuisine combinations
  if (placeCuisines.length > 1) {
    score += 2;
  }
  
  // Multi-purpose venue bonus (e.g., museum;cafe, hotel;restaurant)
  if (placeCategories.length > 1 && placePreferences.size > 1) {
    score += 3;
    if (reasons.length > 0) {
      reasons.push('Versatile venue with multiple offerings');
    }
  }
  
  // Cap at 100
  score = Math.min(score, 100);
  
  // Add default reason if none matched
  if (reasons.length === 0) {
    reasons.push(`${categoryLabel} - popular in the area`);
  }
  
  return {
    match_percentage: score,
    match_reasons: reasons
  };
}

/**
 * Main function to get place insights
 * @param {number} placeId - Place ID
 * @param {number} userId - User ID
 * @param {number} planId - Plan ID (optional)
 * @returns {Promise<Object>} Complete insights object
 */
async function getPlaceInsights(placeId, userId, planId = null, deepfmPrediction = null) {
  // Get place details
  const place = await getPlaceDetails(placeId);
  if (!place) {
    throw new Error('Place not found');
  }
  
  // Get context
  console.log(`[AI INSIGHTS USER ID]: ${userId}`);
  console.log(`[AI INSIGHTS PLANID]: ${planId}`);
  const planContext = userId ? await getPlanContext(userId, planId) : null;
  const nearbyPOIs = await getNearbyPOIs(placeId, 500, 15);
  const scheduledItems = planContext?.plan_id ? await getScheduledItems(planContext.plan_id) : [];
  
  console.log(`[AI PLAN CONTEXT]: ${planContext}`);
  // Generate context hash for caching
  // Cache context must match the columns returned by getPlanContext()
  const cacheContext = {
    placeId,
    deepfmPrediction: deepfmPrediction != null ? Math.round(deepfmPrediction * 100) / 100 : null,
    userPrefs: planContext ? {
      wants_chill_cafe: planContext.wants_chill_cafe,
      wants_nightlife: planContext.wants_nightlife,
      wants_culture: planContext.wants_culture,
      wants_entertainment: planContext.wants_entertainment,
      wants_nature: planContext.wants_nature,
      wants_shopping: planContext.wants_shopping,
      wants_attractions: planContext.wants_attractions,
    } : null,
    nearbyCount: nearbyPOIs.length
  };

  // DEBUG: Log the full context before hashing
  console.log('[CACHE CONTEXT BEFORE HASH]', JSON.stringify(cacheContext, null, 2));

  const contextHash = generateContextHash(cacheContext);

  console.log('[CACHE KEY GENERATED]', {
    placeId,
    fullContextHash: contextHash, // Show FULL hash
    contextHashFirst12: contextHash.substring(0, 12),
    preferences: cacheContext.userPrefs
  });

  // Check cache first
  const cached = await getCachedInsights(placeId, contextHash);
  console.log('[CACHE LOOKUP RESULT]', {
    placeId,
    cacheHit: !!cached,
    willGenerateNew: !cached
  });

  if (cached) {
    return {
      place_id: placeId,
      place_name: place.name,
      place_category: place.category_type,
      ...cached,
      cached: true
    };
  }
  
  // Generate new insights
  const llmContent = await generateLLMContent(place, planContext, nearbyPOIs);
  const heuristicInsights = computeHeuristicInsights(place, nearbyPOIs, scheduledItems);
  const matchScore = calculateMatchScore(place, planContext, deepfmPrediction);
  
  const insights = {
    ...llmContent,
    ...heuristicInsights,
    ...matchScore
  };
  
  // Cache the insights
  await cacheInsights(placeId, contextHash, insights);
  
  return {
    place_id: placeId,
    place_name: place.name,
    place_category: place.category_type,
    ...insights,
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

export {
  getPlaceInsights,
  recordUserFeedback,
  getUserFeedback,
  getNearbyPOIs,
  generateContextHash,
  // Category/cuisine parsing utilities
  parseCompoundCategory,
  parseCompoundCuisine,
  getPrimaryCategory,
  getCategoryLabel,
  getCuisineLabel,
  getPreferencesFromCategory,
  // Classification maps
  CATEGORY_TO_PREFERENCE,
  CUISINE_CATEGORIES
};
