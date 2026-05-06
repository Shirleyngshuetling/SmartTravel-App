import pool from "../clients/pgClient.js";
import getMongo from "../clients/mongoClient.js";
import { getPlaceDetails, getPhotoUrl } from "../clients/googleClient.js";
import { normalizeImageUrl, parseImageUrls, normalizePriceRange} from "../utils/placeHelpers.js";
import logger from "../utils/logger.js";

/**
 * Retrieves destination details from PostgreSQL, enriched with Google Places data.
 * @param {number|string} destinationId - Destination identifier
 * @returns {Promise<Object>} Destination details with all available fields
 * @throws {Error} - will throw if the destination is not found in the database
 * @author - Ethan Williamson (logic) and Elizabeth Hickmott (docs)
 */
export const getDestinationDetails = async (destinationId) => {
  const client = await pool.connect();
  let place;

  try {
    // Fetch destination info from PostgreSQL with related tags and cuisines
    const res = await client.query(
      `SELECT poi.place_id, poi.place_name as name, poi.category,
          poi.city_id, poi.image_urls,
          COALESCE(cuisines_agg.cuisine, ARRAY[]::text[]) AS cuisine,
          ST_Y(poi.geom::geometry) AS lat, ST_X(poi.geom::geometry) AS lon,
          COALESCE(tags_agg.tags, ARRAY[]::text[]) AS tags,
          popularity_score, google_id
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
      [destinationId],
    );

    if (res.rows.length === 0) {
      throw new Error("Destination not found");
    }

    place = res.rows[0];

    // Fetch city name from cities table using city_id
    const cityRes = await client.query(
      `SELECT city_name
       FROM cities
       WHERE city_id = $1`,
      [place.city_id],
    );

    place.city = cityRes.rows[0]?.city_name || null;
  } finally {
    client.release();
  }

  // Parse and normalize image URLs
  const images = parseImageUrls(place.image_urls);
  place.images = images;
  place.image = images[0] || null;

  // Keep tags and cuisine from database
  place.tags = place.tags;
  place.cuisine = place.cuisine;

  // Initialize Google-only fields with null defaults
  place.rating = null;
  place.price = null;
  place.opening_hours = null;
  place.address = null;

  // Enrich with Google Places data if google_id is available
  if (place.google_id) {
    try {
      const googleDetails = await getPlaceDetails(place.google_id);

      if (googleDetails) {
        // Prioritize Google images over database images
        if (googleDetails.photos && googleDetails.photos.length > 0) {
          const photoUrls = googleDetails.photos
            .map(p => getPhotoUrl(p.name))
            .filter(Boolean)
            .map(url => normalizeImageUrl(url));
          if (photoUrls.length > 0) {
            place.images = photoUrls;
            place.image = photoUrls[0];
          }
        }

        // Add opening hours from Google Places API
        if (googleDetails.currentOpeningHours) {
          place.opening_hours = googleDetails.currentOpeningHours;
        }

        // Add formatted address from Google Places API
        if (googleDetails.formattedAddress) {
          place.address = googleDetails.formattedAddress;
        }

        // Add price range from Google Places API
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
        place.rating = Math.round((parseFloat(place.popularity_score) * 4 + 1) * 10) / 10;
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
            `SELECT poi.place_id AS id, poi.place_name, poi.city_id, poi.category,
                    poi.image_urls, ST_Y(poi.geom::geometry) AS lat, ST_X(poi.geom::geometry) AS lon,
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
             ORDER BY ST_Distance(poi.geom, $1) ASC, poi.popularity_score DESC NULLS LAST
             LIMIT 10`,
            [geom, destinationId]
        );

    } finally {
        client.release();
    }

    return (res.rows || []).map(row => ({
        ...row,
        tags: row.tags,
        cuisine: row.cuisine,
    })); // return empty array if no nearby destinations
}

/**
 * Get destinations similar to a given destination based on shared tags and category.
 * Finds places in the same city that share the most tags with the source place,
 * ordered by tag overlap count (descending), then popularity.
 * @param {number|string} destinationId - Source destination identifier
 * @returns {Promise<Array>} Array of similar destination rows
 * @throws {Error} - will throw if the source destination is not found
 * @author - Shirley Ng (logic)
 */
export const getSimilarDestinations = async (destinationId) => {
    const client = await pool.connect();
    let res;
    try {
        // Get the source place's city, category, and tags
        const srcRes = await client.query(
            `SELECT poi.city_id, poi.category,
                    COALESCE(tags_agg.tags, ARRAY[]::text[]) AS tags
             FROM places_of_interest poi
             LEFT JOIN LATERAL (
                 SELECT array_agg(pt.tag_name) AS tags
                 FROM poi_tags pt
                 WHERE pt.place_id = poi.place_id
             ) tags_agg ON TRUE
             WHERE poi.place_id = $1`,
            [destinationId]
        );

        if (srcRes.rows.length === 0) {
            throw new Error("Destination not found");
        }

        const { city_id, category, tags: srcTags } = srcRes.rows[0];

        // Find places in the same city that share tags or category,
        // ordered by number of shared tags (descending), then popularity
        res = await client.query(
            `SELECT poi.place_id AS id, poi.place_name, poi.city_id,
                    poi.category, poi.image_urls, ST_Y(poi.geom::geometry) AS lat, ST_X(poi.geom::geometry) AS lon,
                    COALESCE(tags_agg.tags, ARRAY[]::text[]) AS tags,
                    poi.popularity_score,
                    COALESCE(cuisines_agg.cuisine, ARRAY[]::text[]) AS cuisine,
                    COALESCE(array_length(
                        ARRAY(SELECT unnest(COALESCE(tags_agg.tags, ARRAY[]::text[]))
                              INTERSECT
                              SELECT unnest($3::text[])),
                    1), 0) AS shared_tag_count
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
             WHERE poi.city_id = $1
               AND poi.place_id != $2
               AND (
                   -- Match by shared tags
                   EXISTS (
                       SELECT 1 FROM poi_tags pt
                       WHERE pt.place_id = poi.place_id
                         AND pt.tag_name = ANY($3::text[])
                   )
                   -- Or match by same primary category
                   OR split_part(poi.category, ';', 1) = split_part($4, ';', 1)
               )
             ORDER BY shared_tag_count DESC, poi.popularity_score DESC NULLS LAST
             LIMIT 10`,
            [city_id, destinationId, srcTags || [], category || '']
        );
    } finally {
        client.release();
    }

    return (res.rows || []).map(row => ({
        ...row,
        tags: row.tags,
        cuisine: row.cuisine,
    }));
};

/**
 * Search for destinations by name.
 * @param {string} query - Search text
 * @returns {Promise<Array>} Array of matching destination rows (up to 20)
 * @author - Ethan Williamson (logic) and Elizabeth Hickmott (docs)
 */
/**
 * Get places that other users commonly saved alongside a given destination,
 * based on cross-user tripbag co-occurrence data from MongoDB.
 * Returns an empty array if no co-occurrence data exists for this place.
 *
 * @param {string} destinationId - The place_id (PostgreSQL primary key)
 * @returns {Promise<Array>} Array of co-occurring place rows, sorted by co-occurrence count
 */
export const getAlsoSavedDestinations = async (destinationId) => {
    const db = await getMongo();
    const coocDoc = await db.collection("place_cooccurrence").findOne({ type: "place_cooccurrence" });
    if (!coocDoc) return [];

    const coocMap = (coocDoc.cooccurrence || {})[destinationId];
    if (!coocMap || Object.keys(coocMap).length === 0) return [];

    // Sort co-occurring places by count descending, take top 10
    const ranked = Object.entries(coocMap)
        .sort(([, a], [, b]) => b - a)
        .slice(0, 7)
        .map(([placeId]) => placeId);

    if (ranked.length === 0) return [];

    const client = await pool.connect();
    try {
        const placeholders = ranked.map((_, i) => `$${i + 1}`).join(", ");
        const res = await client.query(
            `SELECT poi.place_id AS id, poi.place_name, poi.city_id,
                    poi.category, poi.image_urls, ST_Y(poi.geom::geometry) AS lat, ST_X(poi.geom::geometry) AS lon,
                    poi.popularity_score,
                    COALESCE(tags_agg.tags, ARRAY[]::text[]) AS tags,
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
             WHERE poi.place_id IN (${placeholders})`,
            ranked
        );

        // Restore the co-occurrence sort order and attach count
        const byId = Object.fromEntries(res.rows.map(r => [r.id, r]));
        return ranked
            .filter(id => byId[id])
            .map(id => ({ ...byId[id], cooc_count: coocMap[id] }));
    } finally {
        client.release();
    }
};

export const searchDestinations = async (query, city) => {
    // Search across poi name/category/tag/cuisine in a single city.
    const client = await pool.connect();
    let res;
    try {
        res = await client.query(
                        `SELECT poi.place_id, poi.place_name, poi.city_id, poi.category,
                                        poi.image_urls AS image,
                                        ST_Y(poi.geom::geometry) AS lat,
                                        ST_X(poi.geom::geometry) AS lon,
                                        ST_AsText(poi.geom::geometry) AS geom,
                                        CASE
                                            WHEN poi.popularity_score IS NULL THEN NULL
                                            ELSE ROUND((poi.popularity_score * 4 + 1)::numeric, 1)
                                        END AS rating,
                                        COALESCE(tags_agg.tags, ARRAY[]::text[]) AS tags,
                                        COALESCE(cuisines_agg.cuisine, ARRAY[]::text[]) AS cuisine,
                                        COALESCE(c.city_name, '') AS city
                         FROM places_of_interest poi
                         LEFT JOIN cities c ON c.city_id = poi.city_id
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
                         WHERE (
                             LOWER(poi.place_name) LIKE LOWER($1)
                             OR LOWER(COALESCE(poi.category, '')) LIKE LOWER($1)
                             OR EXISTS (
                                 SELECT 1
                                 FROM poi_tags pt
                                 WHERE pt.place_id = poi.place_id
                                     AND LOWER(pt.tag_name) LIKE LOWER($1)
                             )
                             OR EXISTS (
                                 SELECT 1
                                 FROM poi_cuisines pc
                                 WHERE pc.place_id = poi.place_id
                                     AND LOWER(pc.cuisine_name) LIKE LOWER($1)
                             )
                         )
                         AND LOWER(c.city_name) = LOWER($2)
                         ORDER BY poi.popularity_score DESC NULLS LAST, poi.place_name ASC
             LIMIT 20`,
                        [`%${query}%`, city]
        );

    } finally {
        client.release();
    }

    return res.rows;
}

