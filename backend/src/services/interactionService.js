import pool from "../utils/pgClient.js";

export const addToWishlist = async (user_id, place_id, note, user_rating) => {
    // Implementation to fetch destination details from database

    const client = await pool.connect();
    let res;

    try {
        res = await client.query(
            `INSERT INTO tripbag_items
            (user_id, place_id, added_at, notes, user_rating, is_removed, removed_at)
            VALUES ($1, $2, NOW(), $3, $4, FALSE, NULL)
            ON CONFLICT (user_id, place_id) DO UPDATE 
            SET is_removed = FALSE, removed_at = NULL, notes = EXCLUDED.notes, user_rating = EXCLUDED.user_rating, added_at = NOW()
            RETURNING *`,
            [user_id, place_id, note, user_rating]
        );
    } finally {
        client.release();
    }

    return { message: "Place added to wishlist" };

}

export const removeFromWishlist = async (user_id, place_id) => {
    const client = await pool.connect();
    let res;
    
    try {
        res = await client.query(
            `UPDATE tripbag_items
            SET is_removed = TRUE, removed_at = NOW()
            WHERE user_id = $1 AND place_id = $2
            RETURNING *`,
            [user_id, place_id]
        );
    } finally {
        client.release();
    }

    return { message: "Place removed from wishlist" };

}