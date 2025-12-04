// get related destinations

// get recommendation score

// search destinations

import pool from "../utils/pgClient.js";

/**
 * Get the details of a destination from Postgres.
 * @param {number|string} destinationId - Destination identifier
 * @returns {Promise<Object>} Destination row with added city_name
 */
export const getDestinationDetails = async (destinationId) => {
    const client = await pool.connect();
    let res;

    try {
        res = await client.query(
            `SELECT id, *
             FROM places_of_interest
             WHERE id = $1`,
            [destinationId]
        );

        if (res.rows.length === 0) {
            throw new Error("Destination not found");
        }

        // get city name from cities table using id
        const cityRes = await client.query(
            `SELECT city_name
             FROM cities
             WHERE city_id = $1`,
            [res.rows[0].city_id]
        );

        res.rows[0].city_name = cityRes.rows[0]?.city_name || null;


    } finally {
        client.release();
    }

    return res.rows[0];
}

/**
 * Get destinations within ~5km of a given destination using PostGIS.
 * @param {number|string} destinationId - Source destination identifier
 * @returns {Promise<Array>} Array of nearby destination rows
 */
export const getNearbyDestinations = async (destinationId) => {

    // make use of PostGIS to find nearby destinations within 5km radius
    const client = await pool.connect();
    let res;
    try {
        // get the geom of the destination
        const destRes = await client.query(
            `SELECT geom
             FROM places_of_interest
             WHERE id = $1`,
            [destinationId]
        );

        if (destRes.rows.length === 0) {
            throw new Error("Destination not found");
        }

        const geom = destRes.rows[0].geom;

        res = await client.query(
            `SELECT id, place_name, city_id, description, category, address, place_rating
             FROM places_of_interest
             WHERE ST_DWithin(geom, $1, 5000) AND id != $2
             LIMIT 10`,
            [geom, destinationId]
        );

    } finally {
        client.release();
    }

    return res.rows ||  []; // return empty array if none found
}

/**
 * Search for destinations by name.
 * @param {string} query - Search text
 * @returns {Promise<Array>} Array of matching destination rows (up to 20)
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

