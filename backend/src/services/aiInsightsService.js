/**
 * @fileoverview AI Insights Service - Generates LLM-powered insights for places
 * Uses self-hosted Llama via Ollama, with Postgres caching
 */

import { pgPool } from '../index.js';
import redisClient from '../utils/redisClient.js';
import crypto from 'crypto';

// Ollama configuration
const OLLAMA_URL = process.env.OLLAMA_URL || 'http://ollama:11434';
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'llama3.2';
const CACHE_TTL_HOURS = 24;

/**
 * Generate a context hash for cache invalidation
 * @param {Object} context - Context object containing user prefs, weather, etc.
 * @returns {string} MD5 hash of the context
 */
function generateContextHash(context) {
  const sortedContext = JSON.stringify(context, Object.keys(context).sort());
  return crypto.createHash('md5').update(sortedContext).digest('hex');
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
  
  const result = await pgPool.query(query, [placeId, radiusMeters, limit]);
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
  const result = await pgPool.query(query, [placeId]);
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
  
  const result = await pgPool.query(query, params);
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
  const result = await pgPool.query(query, [planId]);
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
  const result = await pgPool.query(query, [placeId, contextHash]);
  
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
  
  await pgPool.query(query, [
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
  const prompt = `You are a travel assistant generating insights for a place. Return ONLY valid JSON.

Place Information:
- Name: ${place.name}
- Category: ${place.category} (${place.category_type})
- Description: ${place.description || 'No description available'}
- Tags: ${(place.tags || []).join(', ')}
- Typical Duration: ${place.typical_duration_minutes || 60} minutes

User Preferences:
${context?.wants_chill_cafe ? '- Enjoys chill cafes' : ''}
${context?.wants_culture ? '- Interested in culture/art/history' : ''}
${context?.wants_entertainment ? '- Likes entertainment' : ''}
${context?.wants_nature ? '- Loves nature' : ''}
${context?.wants_nightlife ? '- Enjoys nightlife/dining' : ''}
${context?.wants_shopping ? '- Interested in shopping' : ''}
${context?.wants_attractions ? '- Looking for attractions' : ''}

Nearby Places (for pairing suggestions):
${nearbyPOIs.slice(0, 5).map(p => `- ${p.name} (${p.category}, ${Math.round(p.distance_meters)}m away)`).join('\n')}

Generate insights in this exact JSON format:
{
  "dynamic_tags": ["tag1", "tag2", "tag3"],
  "short_description": "A catchy 1-2 sentence description (max 100 chars)",
  "pro_tips": ["tip1", "tip2"],
  "perfect_for": ["type of traveler 1", "type of traveler 2"],
  "perfect_pairings": "Suggested food/drink pairing",
  "must_do_move": "One signature thing to do here",
  "crowd_vibe_guess": "Expected crowd type and vibe"
}

Return ONLY the JSON object, no other text.`;

  try {
    return await callOllama(prompt);
  } catch (error) {
    // Return fallback content if LLM fails
    console.error('LLM generation failed, using fallback:', error);
    return {
      dynamic_tags: place.tags || ['Explore', 'Discover'],
      short_description: place.description?.substring(0, 100) || `A great ${place.category_type} to visit`,
      pro_tips: ['Visit during off-peak hours for a better experience'],
      perfect_for: ['Curious travelers', 'Adventure seekers'],
      perfect_pairings: 'Try local specialties nearby',
      must_do_move: `Experience the best of ${place.category}`,
      crowd_vibe_guess: 'Mixed crowd, casual atmosphere'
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
  
  // Determine area vibe based on nearby categories
  const categories = nearbyPOIs.map(p => p.category_type);
  const categoryCount = {};
  categories.forEach(cat => {
    categoryCount[cat] = (categoryCount[cat] || 0) + 1;
  });
  
  const dominantCategory = Object.entries(categoryCount)
    .sort((a, b) => b[1] - a[1])[0];
  
  let areaVibe = 'diverse neighborhood';
  if (dominantCategory) {
    const vibeMap = {
      'Restaurant': 'foodie district',
      'Cafe': 'trendy cafe area',
      'Museum': 'cultural quarter',
      'Park': 'green oasis',
      'Bar': 'nightlife hub',
      'Shop': 'shopping district',
      'Temple': 'historic area',
      'Beach': 'coastal zone',
      'Market': 'bustling market area'
    };
    areaVibe = vibeMap[dominantCategory[0]] || 'diverse neighborhood';
  }
  
  // Generate combine-with suggestions
  const combineWith = [];
  const scheduledPlaceIds = new Set(scheduledItems.map(s => s.place_id));
  
  // Find complementary nearby places not already scheduled
  const complementaryPOIs = nearbyPOIs
    .filter(p => !scheduledPlaceIds.has(p.place_id))
    .filter(p => p.distance_meters <= 400);
  
  // Suggest different category types for variety
  const usedCategories = new Set();
  for (const poi of complementaryPOIs) {
    if (!usedCategories.has(poi.category_type) && combineWith.length < 3) {
      const totalTime = (place.typical_duration_minutes || 60) + (poi.typical_duration_minutes || 60);
      
      const cleanCategory = poi.category_type
        ? poi.category_type.replace(/[^a-zA-Z\s]/g, '').trim()
        : null;

      const reason = cleanCategory
        ? `Great ${cleanCategory.toLowerCase()}, just ${Math.round(poi.distance_meters)}m away`
        : `Just ${Math.round(poi.distance_meters)}m away`;

      combineWith.push({
        place_id: poi.place_id,
        name: poi.name,
        category: poi.category_type,
        distance_meters: Math.round(poi.distance_meters),
        walk_time_minutes: Math.round(poi.distance_meters / 80), // ~80m/min walking speed
        combined_duration_minutes: totalTime,
        reason: reason
      });
      usedCategories.add(poi.category_type);
    }
  }
  
  return {
    walkability_score: walkabilityScore,
    area_vibe: areaVibe,
    combine_with: combineWith
  };
}

/**
 * Calculate match score and reasons
 * @param {Object} place - Place details
 * @param {Object} planContext - User's plan context with preferences
 * @returns {Object} Match percentage and reasons
 */
function calculateMatchScore(place, planContext) {
  if (!planContext) {
    return { match_percentage: 75, match_reasons: ['Based on general popularity'] };
  }
  
  const reasons = [];
  let score = 50; // Base score
  
  const placeTags = (place.tags || []).map(t => t.toLowerCase());
  const placeCategory = (place.category_type || '').toLowerCase();
  
  // Check preference matches based on actual travel_plans columns
  if (planContext.wants_chill_cafe) {
    if (placeTags.some(t => ['cafe', 'chill', 'cozy', 'coffee'].includes(t)) ||
        placeCategory === 'cafe') {
      score += 15;
      reasons.push('Perfect for your chill cafe mood');
    }
  }
  
  if (planContext.wants_culture) {  // maps from wants_art_history
    if (placeTags.some(t => ['culture', 'history', 'art', 'museum', 'temple'].includes(t)) ||
        ['museum', 'temple', 'historical'].includes(placeCategory)) {
      score += 15;
      reasons.push('Great for cultural exploration');
    }
  }
  
  if (planContext.wants_entertainment) {
    if (placeTags.some(t => ['entertainment', 'fun', 'activity', 'attraction'].includes(t)) ||
        ['entertainment', 'attraction'].includes(placeCategory)) {
      score += 15;
      reasons.push('Fun entertainment option');
    }
  }
  
  if (planContext.wants_nature) {
    if (placeTags.some(t => ['nature', 'garden', 'green', 'scenic', 'park'].includes(t)) ||
        ['park', 'garden', 'beach', 'viewpoint'].includes(placeCategory)) {
      score += 15;
      reasons.push('Nature lover\'s pick');
    }
  }
  
  if (planContext.wants_nightlife) {  // maps from wants_dining_nightlife
    if (placeTags.some(t => ['nightlife', 'bar', 'club', 'night', 'dining', 'restaurant'].includes(t)) ||
        ['bar', 'club', 'restaurant'].includes(placeCategory)) {
      score += 15;
      reasons.push('Great for dining & nightlife');
    }
  }
  
  if (planContext.wants_shopping) {
    if (placeTags.some(t => ['shopping', 'market', 'boutique', 'mall'].includes(t)) ||
        ['shop', 'market', 'mall'].includes(placeCategory)) {
      score += 15;
      reasons.push('Shopping opportunity');
    }
  }
  
  if (planContext.wants_attractions) {
    if (placeTags.some(t => ['attraction', 'landmark', 'popular', 'must-see'].includes(t)) ||
        ['landmark', 'attraction', 'viewpoint'].includes(placeCategory)) {
      score += 15;
      reasons.push('Must-see attraction');
    }
  }
  
  // Add popularity bonus
  if (place.popularity_score > 0.8) {  // popularity_score is DECIMAL(4,3) so 0-1 range
    score += 5;
    reasons.push('Highly rated by visitors');
  }
  
  // Cap at 100
  score = Math.min(score, 100);
  
  // Add default reason if none matched
  if (reasons.length === 0) {
    reasons.push('Popular destination in the area');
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
async function getPlaceInsights(placeId, userId, planId = null) {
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
  const cacheContext = {
    placeId,
    userPrefs: planContext ? {
      wants_adventure: planContext.wants_adventure,
      wants_chill_cafe: planContext.wants_chill_cafe,
      wants_culture: planContext.wants_culture,
      wants_local_scene: planContext.wants_local_scene,
      wants_nature: planContext.wants_nature,
      wants_nightlife: planContext.wants_nightlife,
      wants_photo_spots: planContext.wants_photo_spots,
      wants_shopping: planContext.wants_shopping
    } : null,
    nearbyCount: nearbyPOIs.length
  };
  const contextHash = generateContextHash(cacheContext);
  
  // Check cache first
  const cached = await getCachedInsights(placeId, contextHash);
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
  const matchScore = calculateMatchScore(place, planContext);
  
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
  
  await pgPool.query(query, [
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
  const result = await pgPool.query(query, [userId, placeId]);
  return result.rows[0] || null;
}

export {
  getPlaceInsights,
  recordUserFeedback,
  getUserFeedback,
  getNearbyPOIs,
  generateContextHash
};
