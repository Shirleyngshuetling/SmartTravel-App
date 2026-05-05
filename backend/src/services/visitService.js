import pool from "../clients/pgClient.js";
import logger from "../utils/logger.js";

// ─── Schedule Entry Completion ─────────────────────────────────

/**
 * Marks a single schedule entry as completed or uncompleted.
 * @param {string} scheduleId - The schedule entry ID
 * @param {boolean} isCompleted - Whether to mark as completed (default true)
 * @returns {Promise<object|null>} The updated schedule entry, or null if not found
 * @author Shirley Ng
 */
export async function markEntryCompleted(scheduleId, isCompleted = true) {
    const client = await pool.connect();

    try {
        const result = await client.query(
            `UPDATE schedule_entries
             SET is_completed = $1,
                 completed_at = CASE WHEN $1 THEN NOW() ELSE NULL END,
                 updated_at = NOW()
             WHERE schedule_id = $2
             RETURNING *`,
            [isCompleted, scheduleId]
        );

        return result.rows[0] || null;
    } finally {
        client.release();
    }
}

/**
 * Marks multiple schedule entries as completed in a single query.
 * @param {string[]} scheduleIds - Array of schedule entry IDs
 * @returns {Promise<object[]>} The updated schedule entries
 * @author Shirley Ng
 */
export async function batchMarkEntriesCompleted(scheduleIds) {
    const client = await pool.connect();

    try {
        const result = await client.query(
            `UPDATE schedule_entries
             SET is_completed = TRUE,
                 completed_at = COALESCE(completed_at, NOW()),
                 updated_at = NOW()
             WHERE schedule_id = ANY($1)
             RETURNING *`,
            [scheduleIds]
        );

        return result.rows;
    } finally {
        client.release();
    }
}

/**
 * Retrieves the completion status for every day and entry in a plan.
 * @param {string} planId - The travel plan ID
 * @returns {Promise<{plan_id: string, days: object[], plan_completed: boolean}>}
 */
export async function getPlanCompletion(planId) {
    const client = await pool.connect();

    try {
        const result = await client.query(
            `SELECT td.day_id, td.day_number,
                    se.schedule_id, se.place_id, se.is_completed, se.completed_at,
                    poi.place_name
             FROM trip_days td
             LEFT JOIN schedule_entries se ON se.day_id = td.day_id
             LEFT JOIN places_of_interest poi ON se.place_id = poi.place_id
             WHERE td.plan_id = $1
             ORDER BY td.day_number, se.sequence_order`,
            [planId]
        );

        // Group rows by day
        const daysMap = {};
        for (const row of result.rows) {
            if (!daysMap[row.day_id]) {
                daysMap[row.day_id] = {
                    day_id: row.day_id,
                    day_number: row.day_number,
                    entries: [],
                };
            }
            if (row.schedule_id) {
                daysMap[row.day_id].entries.push({
                    schedule_id: row.schedule_id,
                    place_id: row.place_id,
                    place_name: row.place_name,
                    is_completed: row.is_completed,
                    completed_at: row.completed_at,
                });
            }
        }

        const days = Object.values(daysMap).sort((a, b) => a.day_number - b.day_number);
        days.forEach(d => {
            // Empty days (no schedule entries) are considered completed
            d.all_completed = d.entries.length === 0 || d.entries.every(e => e.is_completed);
        });

        const plan_completed = days.length > 0 && days.every(d => d.all_completed);

        return { plan_id: planId, days, plan_completed };
    } finally {
        client.release();
    }
}

// ─── Media Pins ────────────────────────────────────────────────

/**
 * Creates a new media pin (photo/mood/note footprint).
 * @param {string} userId - The user ID
 * @param {object} pinData - Pin details
 * @param {string} pinData.plan_id - The travel plan ID
 * @param {number} pinData.day_index - 0-based day index
 * @param {string} [pinData.place_id] - Optional linked place
 * @param {string} [pinData.photo] - Base64 photo data
 * @param {string} [pinData.mood] - Emoji mood marker
 * @param {string} [pinData.note] - Freeform text note
 * @param {number} [pinData.lat] - Latitude
 * @param {number} [pinData.lon] - Longitude
 * @returns {Promise<object>} The created media pin
 * @author Shirley Ng
 */
export async function createMediaPin(userId, pinData) {
    const client = await pool.connect();

    try {
        // Verify plan exists and belongs to user
        const planCheck = await client.query(
            `SELECT plan_id FROM travel_plans WHERE plan_id = $1 AND user_id = $2`,
            [pinData.plan_id, userId]
        );

        if (planCheck.rows.length === 0) {
            return null; // Plan not found or doesn't belong to user
        }

        const result = await client.query(
            `INSERT INTO media_pins (plan_id, day_index, place_id, photo_data, mood, note, geom)
             VALUES ($1, $2, $3, $4, $5, $6,
                     CASE WHEN $7::NUMERIC IS NOT NULL AND $8::NUMERIC IS NOT NULL
                          THEN ST_SetSRID(ST_MakePoint($8::NUMERIC, $7::NUMERIC), 4326)::geography
                          ELSE NULL
                     END)
             RETURNING pin_id, plan_id, day_index, place_id, photo_data, mood, note,
                       ST_Y(geom::geometry) AS lat, ST_X(geom::geometry) AS lon, created_at`,
            [
                pinData.plan_id,
                pinData.day_index,
                pinData.place_id || null,
                pinData.photo || null,
                pinData.mood || null,
                pinData.note || null,
                pinData.lat || null,
                pinData.lon || null
            ]
        );
        return result.rows[0] || null;
    } finally {
        client.release();
    }
}

/**
 * Retrieves all media pins for a plan, joined with place names.
 * @param {string} planId - The travel plan ID
 * @returns {Promise<object[]>} Array of media pin records
 * @author Shirley Ng
 */
export async function getMediaPins(planId) {
    const client = await pool.connect();

    try {
        const result = await client.query(
            `SELECT mp.pin_id, mp.plan_id, mp.day_index, mp.place_id,
                    mp.photo_data, mp.mood, mp.note,
                    ST_Y(mp.geom::geometry) AS lat, ST_X(mp.geom::geometry) AS lon,
                    mp.created_at, poi.place_name
             FROM media_pins mp
             LEFT JOIN places_of_interest poi ON mp.place_id = poi.place_id
             WHERE mp.plan_id = $1
             ORDER BY mp.created_at ASC`,
            [planId]
        );

        return result.rows;
    } finally {
        client.release();
    }
}

// ─── Reopen Plan ────────────────────────────────────────────────

/**
 * Resets all completion flags for every schedule entry in a plan,
 * allowing the user to resume or re-edit the trip.
 * @param {string} planId - The travel plan ID
 * @returns {Promise<{reset_count: number}>}
 */
export async function reopenPlan(planId) {
    const client = await pool.connect();

    try {
        const result = await client.query(
            `UPDATE schedule_entries
             SET is_completed = FALSE,
                 completed_at = NULL,
                 updated_at = NOW()
             WHERE day_id IN (
                 SELECT day_id FROM trip_days WHERE plan_id = $1
             )
             RETURNING schedule_id`,
            [planId]
        );

        return { reset_count: result.rowCount };
    } finally {
        client.release();
    }
}

/**
 * Deletes a media pin by its ID.
 * @param {string} pinId - The media pin ID
 * @returns {Promise<boolean>} True if deleted, false if not found
 * @author Shirley Ng
 */
export async function deleteMediaPin(pinId) {
    const client = await pool.connect();

    try {
        const result = await client.query(
            `DELETE FROM media_pins WHERE pin_id = $1 RETURNING pin_id`,
            [pinId]
        );

        return result.rowCount > 0;
    } finally {
        client.release();
    }
}
