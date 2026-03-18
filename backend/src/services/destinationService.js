import pool from "../utils/pgClient.js";
import { getPlaceDetails, getPhotoUrl } from "../utils/googleClient.js";
import { normalizeImageUrl, parseImageUrls, normalizePriceRange, parseTags, parseCuisines } from "../utils/placeHelpers.js";
import logger from "../utils/logger.js";

/**
 * Get the details of a destination from PostgreSQL, enriched with Google data.
 * @param {number|string} destinationId - Destination identifier
 * @returns {Promise<Object>} Destination details with all available fields
 * @throws - will throw if the destination is not found in the database
 * @author - Ethan Williamson (logic) and Elizabeth Hickmott (docs)
 */
export const getDestinationDetails = async (destinationId) => {
    const client = await pool.connect();
    let place;

    try {
        const res = await client.query( //fetches the destination info from postgreSQL
                `SELECT poi.place_id, poi.place_name as name, poi.description, poi.category,
                    poi.city_id, poi.image_urls,
                    COALESCE(cuisines_agg.cuisine, ARRAY[]::text[]) AS cuisine,
                    poi.lat, poi.lon,
                    COALESCE(tags_agg.tags, ARRAY[]::text[]) AS tags,
                    popularity_score, typical_duration_minutes, google_id
             FROM places_of_interest poi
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
             WHERE poi.place_id = $1`,
            [destinationId]
        );

        if (res.rows.length === 0) {
            throw new Error("Destination not found");
        }

        place = res.rows[0];

        // get city name from cities table using city_id
        const cityRes = await client.query(
            `SELECT city_name
             FROM cities
             WHERE city_id = $1`,
            [place.city_id]
        );

        place.city = cityRes.rows[0]?.city_name || null;

    } finally {
        client.release();
    }

    // Parse and normalize images
    const images = parseImageUrls(place.image_urls);
    place.images = images;
    place.image = images[0] || null;

    // Normalize tags
    place.tags = parseTags(place.tags);
    place.cuisine = parseCuisines(place.cuisine);

    // Initialize Google-only fields
    place.rating = null;
    place.price = null;
    place.opening_hours = null;
    place.address = null;

    // Enrich with Google Places data if google_id exists
    if (place.google_id) {
        try {
            const googleDetails = await getPlaceDetails(place.google_id);
            
            if (googleDetails) {
                // Update image if not available from database
                if ((!place.images || place.images.length === 0) && googleDetails.photos && googleDetails.photos.length > 0) {
                    const photoUrl = getPhotoUrl(googleDetails.photos[0].name);
                    if (photoUrl) {
                        place.image = normalizeImageUrl(photoUrl);
                        place.images = [place.image];
                    }
                }

                // Add opening hours
                if (googleDetails.currentOpeningHours) {
                    place.opening_hours = googleDetails.currentOpeningHours;
                }

                // Add formatted address from Google Places API
                if (googleDetails.formattedAddress) {
                    place.address = googleDetails.formattedAddress;
                }

                // Add price range
                if (googleDetails.priceRange) {
                    place.price = normalizePriceRange(googleDetails.priceRange);
                }

                // Add rating
                if (googleDetails.rating) {
                    place.rating = googleDetails.rating;
                }
            }
        } catch (gErr) {
            logger.warn(`Failed to fetch Google details for place ${destinationId}`, { 
                error: gErr && gErr.message 
            });
        }
    }

    // Fall back to popularity_score (0-1 scale) converted to 5-star rating
    if (place.rating == null && place.popularity_score != null) {
        place.rating = Math.round(parseFloat(place.popularity_score) * 5 * 10) / 10;
    }

    return place;
}

/**
 * Get destinations within ~5km of a given destination using PostGIS.
 * @param {number|string} destinationId - Source destination identifier
 * @returns {Promise<Array>} Array of nearby destination rows
 * @throws - will throw an error if the source destination does not exist
 * @author - Ethan Williamson (logic) and Elizabeth Hickmott (docs)
 */
export const getNearbyDestinations = async (destinationId) => {

    // make use of PostGIS to find nearby destinations within 5km radius
    const client = await pool.connect();
    let res;
    try {
        // get the geom column of the source  destination
        const destRes = await client.query(
            `SELECT geom
             FROM places_of_interest
             WHERE place_id = $1`,
            [destinationId]
        );

        if (destRes.rows.length === 0) {
            throw new Error("Destination not found");
        }

        const geom = destRes.rows[0].geom;

        //Query nearby destinations within 5km radius, excluding the source.
        res = await client.query(
            `SELECT poi.place_id AS id, poi.place_name, poi.city_id, poi.description, poi.category,
                    poi.image_urls, poi.lat, poi.lon,
                    COALESCE(tags_agg.tags, ARRAY[]::text[]) AS tags,
                    poi.popularity_score,
                    COALESCE(cuisines_agg.cuisine, ARRAY[]::text[]) AS cuisine
             FROM places_of_interest poi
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
             WHERE ST_DWithin(poi.geom, $1, 5000) AND poi.place_id != $2
             LIMIT 10`,
            [geom, destinationId]
        );

    } finally {
        client.release();
    }

    return (res.rows || []).map(row => ({
        ...row,
        tags: parseTags(row.tags),
        cuisine: parseCuisines(row.cuisine),
    })); // return empty array if no nearby destinations
}

/**
 * Search for destinations by name.
 * @param {string} query - Search text
 * @returns {Promise<Array>} Array of matching destination rows (up to 20)
 * @author - Ethan Williamson (logic) and Elizabeth Hickmott (docs)
 */
export const searchDestinations = async (query) => {
    // Implementation to search destinations in database
    
    const client = await pool.connect();
    let res;
    try {
        res = await client.query(
            `SELECT id, place_name, city_id, description, category, address, place_rating
             FROM places_of_interest
             WHERE LOWER(place_name) LIKE LOWER($1)
             LIMIT 20`,
            [`%${query}%`]
        );

    } finally {
        client.release();
    }

    return res.rows;
}

