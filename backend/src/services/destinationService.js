// get destination details

// get related destinations

// get recommendation score

// search destinations

import crypto from "crypto";
import redis from "../utils/redisClient.js";
import getMongo from "../utils/mongoClient.js";
import pool from "../utils/pgClient.js";

export const getDestinationDetails = async (destinationId) => {
    // Implementation to fetch destination details from database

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

    // place_id, city_id, place_name, description, category, address, place_rating, price_range, total_reviews, image_urls, typical_duration_minutes, opening_hours, lat, lon, geom
}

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

export const getRecommendationScore = async (destinationId) => {
    // Implementation to fetch recommendation score from database

    
    const client = await pool.connect();
    let res;
    try {
        res = await client.query(
            `SELECT rp.place_id, rp.rank, rp.confidence_score
             FROM recommendation_places rp
             JOIN recommendations r ON rp.rec_id = r.rec_id
             WHERE rp.place_id = $1
             ORDER BY r.generated_at DESC
             LIMIT 1`,
            [destinationId]
        );

        if (res.rows.length === 0) {
            throw new Error("No recommendation score found for this destination");
        }

    } finally {
        client.release();
    }

    return res.rows[0];
}
        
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

