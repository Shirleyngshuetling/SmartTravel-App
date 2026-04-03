import pool from "../clients/pgClient.js";

/**
 * Checks if a string looks like a numeric ID (digits only, possibly with leading zeros).
 * @param {string} str - The string to check
 * @returns {boolean} True if the string is numeric
 */
function isNumericId(str) {
    return /^\d+$/.test(str);
}

/**
 * Resolves a city identifier to a city_id.
 * If the input is numeric (looks like an ID), returns it as-is.
 * Otherwise, looks up the city by name (case-insensitive).
 * 
 * @param {string} cityIdentifier - Either a city_id (numeric) or city name
 * @returns {Promise<string|null>} The resolved city_id or null if not found
 */
async function resolveCityId(cityIdentifier) {
    if (isNumericId(cityIdentifier)) {
        return cityIdentifier;
    }

    // Look up city by name
    const result = await pool.query(
        `SELECT city_id FROM cities WHERE LOWER(city_name) = LOWER($1) LIMIT 1`,
        [cityIdentifier]
    );

    return result.rows.length > 0 ? result.rows[0].city_id : null;
}

/**
 * Gets all tripbag items for a user filtered by city.
 *
 * @param {string} userId - The user ID
 * @param {string} cityIdOrName - The city ID (UUID) or city name to filter places by
 * @returns {Promise<Array>} Array of tripbag items with place details
 */
export async function getTripbagByUserAndCity(userId, cityIdOrName) {
    // Resolve city name to city_id if needed
    const cityId = await resolveCityId(cityIdOrName);
    
    if (!cityId) {
        return []; // City not found
    }

    const result = await pool.query(
        `SELECT
            ti.tripbag_id,
            ti.user_id,
            ti.place_id,
            ti.added_at,
            poi.place_name,
            poi.category,
            poi.popularity_score,
            poi.image_urls,
                COALESCE(tags_agg.tags, ARRAY[]::text[]) AS tags,
                COALESCE(cuisines_agg.cuisine, ARRAY[]::text[]) AS cuisine,
            ST_Y(poi.geom::geometry) AS lat,
            ST_X(poi.geom::geometry) AS lon,
            poi.city_id
         FROM tripbag_items ti
         JOIN places_of_interest poi ON ti.place_id = poi.place_id
            LEFT JOIN LATERAL (
                SELECT array_agg(pt.tag_name ORDER BY pt.tag_name) AS tags
                FROM poi_tags pt
                WHERE pt.place_id = poi.place_id
            ) tags_agg ON TRUE
            LEFT JOIN LATERAL (
                SELECT array_agg(pc.cuisine_name ORDER BY pc.cuisine_name) AS cuisine
                FROM poi_cuisines pc
                WHERE pc.place_id = poi.place_id
            ) cuisines_agg ON TRUE
         WHERE ti.user_id = $1
           AND poi.city_id = $2
         ORDER BY ti.added_at DESC`,
        [userId, cityId]
    );

    return result.rows.map(row => ({
        ...row,
        cuisine: row.cuisine,
    }));
}

/**
 * Gets all tripbag items for a user (across all cities).
 *
 * @param {string} userId - The user ID
 * @returns {Promise<Array>} Array of tripbag items with place details
 */
export async function getTripbagByUser(userId) {
    const result = await pool.query(
        `SELECT
            ti.tripbag_id,
            ti.user_id,
            ti.place_id,
            ti.added_at,
            poi.place_name,
            poi.category,
            poi.popularity_score,
            poi.image_urls,
                COALESCE(tags_agg.tags, ARRAY[]::text[]) AS tags,
                COALESCE(cuisines_agg.cuisine, ARRAY[]::text[]) AS cuisine,
            ST_Y(poi.geom::geometry) AS lat,
            ST_X(poi.geom::geometry) AS lon,
            poi.city_id,
            c.city_name,
            c.country
         FROM tripbag_items ti
         JOIN places_of_interest poi ON ti.place_id = poi.place_id
            LEFT JOIN LATERAL (
                SELECT array_agg(pt.tag_name ORDER BY pt.tag_name) AS tags
                FROM poi_tags pt
                WHERE pt.place_id = poi.place_id
            ) tags_agg ON TRUE
            LEFT JOIN LATERAL (
                SELECT array_agg(pc.cuisine_name ORDER BY pc.cuisine_name) AS cuisine
                FROM poi_cuisines pc
                WHERE pc.place_id = poi.place_id
            ) cuisines_agg ON TRUE
         LEFT JOIN cities c ON poi.city_id = c.city_id
         WHERE ti.user_id = $1
         ORDER BY ti.added_at DESC`,
        [userId]
    );

    return result.rows.map(row => ({
        ...row,
        cuisine: row.cuisine,
    }));
}

/**
 * Adds a place to the user's tripbag.
 *
 * @param {string} userId - The user ID
 * @param {string} placeId - The place ID to add
 * @returns {Promise<object>} The created tripbag item
 */
export async function addPlaceToTripbag(userId, placeId) {
    const result = await pool.query(
        `INSERT INTO tripbag_items (user_id, place_id, added_at)
         VALUES ($1, $2, CURRENT_TIMESTAMP)
         ON CONFLICT (user_id, place_id)
         DO UPDATE SET
            added_at = CURRENT_TIMESTAMP
         RETURNING tripbag_id, user_id, place_id, added_at`,
        [userId, placeId]
    );

    return result.rows[0];
}

/**
 * Removes a place from the user's tripbag.
 *
 * @param {string} userId - The user ID
 * @param {string} placeId - The place ID to remove
 * @returns {Promise<object|null>} The removed tripbag item or null if not found
 */
export async function removePlaceFromTripbag(userId, placeId) {
    const result = await pool.query(
        `DELETE FROM tripbag_items
         WHERE user_id = $1
           AND place_id = $2
         RETURNING tripbag_id, user_id, place_id, added_at`,
        [userId, placeId]
    );

    return result.rows[0] || null;
}


/**
 * Checks if a place exists in the user's tripbag.
 *
 * @param {string} userId - The user ID
 * @param {string} placeId - The place ID
 * @returns {Promise<boolean>} True if the place is in the tripbag
 */
export async function isPlaceInTripbag(userId, placeId) {
    const result = await pool.query(
        `SELECT 1 FROM tripbag_items
         WHERE user_id = $1
           AND place_id = $2`,
        [userId, placeId]
    );

    return result.rows.length > 0;
}
