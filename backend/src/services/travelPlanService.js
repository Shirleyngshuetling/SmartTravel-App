import pool from "../clients/pgClient.js";
import logger from "../utils/logger.js";
import { normalizeSelectedPreferences } from "../utils/planPreferences.js";

const PLAN_PREFERENCE_SELECT_SQL = `
                COALESCE(tp_prefs.selected_preferences, ARRAY[]::text[]) AS selected_preferences
`;

const PLAN_PREFERENCE_JOIN_SQL = `
             LEFT JOIN LATERAL (
                 SELECT
                     array_agg(tpp.preference_key ORDER BY tpp.preference_key) AS selected_preferences
                 FROM travel_plan_preferences tpp
                 WHERE tpp.plan_id = tp.plan_id
             ) tp_prefs ON TRUE
`;

function extractSelectedPreferencesFromPayload(payload = {}) {
    return normalizeSelectedPreferences(payload.selected_preferences ?? []);
}

function attachPreferenceFields(plan, selectedPreferences) {
    return {
        ...plan,
        selected_preferences: selectedPreferences,
    };
}

async function getSelectedPreferences(client, planId) {
    const preferenceRes = await client.query(
        `SELECT preference_key
         FROM travel_plan_preferences
         WHERE plan_id = $1
         ORDER BY preference_key`,
        [planId]
    );

    return preferenceRes.rows.map(row => row.preference_key);
}

async function replaceSelectedPreferences(client, planId, selectedPreferences) {
    await client.query(
        `DELETE FROM travel_plan_preferences WHERE plan_id = $1`,
        [planId]
    );

    if (selectedPreferences.length === 0) {
        return;
    }

    const placeholders = selectedPreferences
        .map((_, idx) => `($1, $${idx + 2})`)
        .join(", ");

    await client.query(
        `INSERT INTO travel_plan_preferences (plan_id, preference_key)
         VALUES ${placeholders}`,
        [planId, ...selectedPreferences]
    );
}

/**
 * Retrieves all travel plans for a user with associated trip days and schedule entries.
 * @param {string} userId - The user ID to retrieve plans for
 * @returns {Promise<Array>} Array of travel plans with nested trip_days and schedule_entries
 */
export async function getUserTravelPlans(userId) {
    const client = await pool.connect();

    try {
        // Get all travel plans for user
        const plansRes = await client.query(
            `SELECT tp.*, c.city_name, c.country,
                    ${PLAN_PREFERENCE_SELECT_SQL}
             FROM travel_plans tp
             LEFT JOIN cities c ON tp.city_id = c.city_id
             ${PLAN_PREFERENCE_JOIN_SQL}
             WHERE tp.user_id = $1
             ORDER BY tp.created_at DESC`,
            [userId]
        );

        const plans = plansRes.rows;

        // For each plan, fetch trip_days and schedule_entries
        for (const plan of plans) {
            // Get trip_days
            const daysRes = await client.query(
                `SELECT * FROM trip_days
                 WHERE plan_id = $1
                 ORDER BY day_number`,
                [plan.plan_id]
            );
            plan.trip_days = daysRes.rows;

            // Get schedule_entries with place details for each day
            const dayIds = daysRes.rows.map(day => day.day_id);
            if (dayIds.length > 0) {
                const entriesRes = await client.query(
                    `SELECT 
                        se.*,
                        poi.place_id,
                        poi.place_name,
                        ST_Y(poi.geom::geometry) AS lat,
                        ST_X(poi.geom::geometry) AS lon,
                        poi.image_urls,
                        poi.category,
                        td.day_number
                     FROM schedule_entries se
                     LEFT JOIN places_of_interest poi ON se.place_id = poi.place_id
                     LEFT JOIN trip_days td ON se.day_id = td.day_id
                     WHERE se.day_id = ANY($1)
                     ORDER BY td.day_number, se.sequence_order`,
                    [dayIds]
                );
                plan.schedule_entries = entriesRes.rows;
            } else {
                plan.schedule_entries = [];
            }
        }

        return plans;
    } finally {
        client.release();
    }
}

/**
 * Gets a single travel plan by ID with complete data including trip_days and schedule_entries.
 * @param {string} planId - The plan id to fetch
 * @returns {Promise<object|null>} - Travel plan with nested trip_days and schedule_entries, or null if not found
 */
export async function getTravelPlan(planId) {
    const client = await pool.connect();

    try {
        // Get the travel plan with city information
        const planRes = await client.query(
            `SELECT tp.*, c.city_name, c.country,
                    ${PLAN_PREFERENCE_SELECT_SQL}
             FROM travel_plans tp
             LEFT JOIN cities c ON tp.city_id = c.city_id
             ${PLAN_PREFERENCE_JOIN_SQL}
             WHERE tp.plan_id = $1`,
            [planId]
        );

        if (planRes.rows.length === 0) {
            return null;
        }

        const plan = planRes.rows[0];

        // Get trip_days
        const daysRes = await client.query(
            `SELECT * FROM trip_days
             WHERE plan_id = $1
             ORDER BY day_number`,
            [planId]
        );
        plan.trip_days = daysRes.rows;

        // Get schedule_entries with complete place details
        const dayIds = daysRes.rows.map(day => day.day_id);
        if (dayIds.length > 0) {
            const entriesRes = await client.query(
                `SELECT
                    se.*,
                    poi.place_id,
                    poi.place_name,
                    ST_Y(poi.geom::geometry) AS lat,
                    ST_X(poi.geom::geometry) AS lon,
                    poi.image_urls,
                    poi.category,
                    COALESCE(tags_agg.tags, ARRAY[]::text[]) AS tags,
                    td.day_number
                 FROM schedule_entries se
                 LEFT JOIN places_of_interest poi ON se.place_id = poi.place_id
                 LEFT JOIN LATERAL (
                     SELECT array_agg(pt.tag_name ORDER BY pt.tag_name) AS tags
                     FROM poi_tags pt
                     WHERE pt.place_id = poi.place_id
                 ) tags_agg ON TRUE
                 LEFT JOIN trip_days td ON se.day_id = td.day_id
                 WHERE se.day_id = ANY($1)
                 ORDER BY td.day_number, se.sequence_order`,
                [dayIds]
            );
            plan.schedule_entries = entriesRes.rows;
        } else {
            plan.schedule_entries = [];
        }

        return plan;
    } finally {
        client.release();
    }
}

/**
 * Creates a new travel plan with associated trip days and schedule entries.
 * @param {string} userId - The user id of the user creating the plan
 * @param {object} planDetails - Details of the travel plan including entries
 * @returns {Promise<object>} - The created travel plan with all associated data
 * @author - Ethan Williamson (logic) and Elizabeth Hickmott (docs)
 */
export async function createTravelPlan(userId, planDetails) {
    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        // Resolve city_id if not provided or if city name is given
        let cityId = planDetails.city_id;
        if (!cityId && planDetails.city) {
            const cityRes = await client.query(
                `SELECT city_id FROM cities WHERE LOWER(city_name) = LOWER($1) LIMIT 1`,
                [planDetails.city]
            );
            if (cityRes.rows.length > 0) {
                cityId = cityRes.rows[0].city_id;
            } else {
                throw new Error(`City not found: ${planDetails.city}`);
            }
        }

        if (!cityId) {
            throw new Error("city_id or city name is required");
        }

        const selectedPreferences = extractSelectedPreferencesFromPayload(planDetails);

        // Insert the travel plan
        const planRes = await client.query(
            `INSERT INTO travel_plans (
                user_id, plan_name, city_id, start_date, end_date,
                plan_icon, plan_icon_lib, plan_icon_color
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
            RETURNING *`,
            [
                userId,
                planDetails.plan_name,
                cityId,
                planDetails.start_date,
                planDetails.end_date,
                planDetails.plan_icon || null,
                planDetails.plan_icon_lib || null,
                planDetails.plan_icon_color || null
            ]
        );

        const plan = planRes.rows[0];
        await replaceSelectedPreferences(client, plan.plan_id, selectedPreferences);
        const createdDays = [];
        const createdEntries = [];

        // Process entries and create trip_days and schedule_entries
        if (planDetails.entries && Array.isArray(planDetails.entries)) {
            // Group entries by day_number
            const entriesByDay = {};
            for (const entry of planDetails.entries) {
                const dayNum = entry.day_number;
                if (!entriesByDay[dayNum]) {
                    entriesByDay[dayNum] = [];
                }
                entriesByDay[dayNum].push(entry);
            }

            // Create trip_days and schedule_entries for each day
            for (const [dayNumber, dayEntries] of Object.entries(entriesByDay)) {
                // Calculate date for this day based on start_date
                let dayDate = null;
                if (planDetails.start_date) {
                    const startDate = new Date(planDetails.start_date);
                    startDate.setDate(startDate.getDate() + (parseInt(dayNumber) - 1));
                    dayDate = startDate.toISOString().split("T")[0];
                }

                // Insert trip_day
                const dayStartTime = dayEntries[0]?.start_time || null;
                const dayRes = await client.query(
                    `INSERT INTO trip_days (plan_id, day_number, date, start_time)
                     VALUES ($1, $2, $3, $4)
                     RETURNING *`,
                    [plan.plan_id, parseInt(dayNumber), dayDate, dayStartTime]
                );
                const tripDay = dayRes.rows[0];
                createdDays.push(tripDay);

                // Insert schedule_entries for this day
                for (const entry of dayEntries) {
                    const entryRes = await client.query(
                        `INSERT INTO schedule_entries (
                            day_id, place_id, sequence_order, notes, dwell_minutes
                        )
                        VALUES ($1, $2, $3, $4, $5)
                        RETURNING *`,
                        [
                            tripDay.day_id,
                            entry.place_id,
                            entry.sequence_order,
                            entry.notes || null,
                            entry.dwell_minutes || null
                        ]
                    );
                    createdEntries.push(entryRes.rows[0]);
                }
            }
        }

        await client.query("COMMIT");

        return {
            ...attachPreferenceFields(plan, selectedPreferences),
            trip_days: createdDays,
            schedule_entries: createdEntries
        };
    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    } finally {
        client.release();
    }
}

/**
 * Deletes a travel plan and all associated data (trip_days, schedule_entries cascade).
 * @param {string} planId - The id of the travel plan to delete
 * @returns {Promise<{message: string}>} - Confirmation message
 * @author - Ethan Williamson (logic) and Elizabeth Hickmott (docs)
 */
export async function deleteTravelPlan(planId) {
    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        // Delete travel plan (trip_days and schedule_entries cascade)
        const result = await client.query(
            `DELETE FROM travel_plans WHERE plan_id = $1 RETURNING plan_id`,
            [planId]
        );

        await client.query("COMMIT");

        if (result.rowCount === 0) {
            return { message: "Travel plan not found" };
        }

        return { message: "Travel plan deleted successfully" };
    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    } finally {
        client.release();
    }
}

/**
 * Updates a travel plan and its associated trip days and schedule entries.
 * @param {string} planId - The id of the travel plan to update
 * @param {object} updates - The updated plan details
 * @returns {Promise<object>} - The updated travel plan with all associated data
 * @author - Ethan Williamson (logic) and Elizabeth Hickmott (docs)
 */
export async function updateTravelPlan(planId, updates) {
    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        // Resolve city_id if city name is provided
        let cityId = updates.city_id;
        if (!cityId && updates.city) {
            const cityRes = await client.query(
                `SELECT city_id FROM cities WHERE LOWER(city_name) = LOWER($1) LIMIT 1`,
                [updates.city]
            );
            if (cityRes.rows.length > 0) {
                cityId = cityRes.rows[0].city_id;
                updates.city_id = cityId; // Update the updates object
                delete updates.city; // Remove the city field
            } else {
                throw new Error(`City not found: ${updates.city}`);
            }
        }

        const hasPreferenceUpdates = Object.prototype.hasOwnProperty.call(updates, "selected_preferences");

        // Build dynamic update for travel_plans table
        const planFields = [
            "plan_name", "city_id", "start_date", "end_date",
            "plan_icon", "plan_icon_lib", "plan_icon_color"
        ];

        const setClauses = [];
        const values = [];
        let idx = 1;

        for (const field of planFields) {
            if (updates[field] !== undefined) {
                setClauses.push(`${field} = $${idx}`);
                values.push(updates[field]);
                idx++;
            }
        }

        let plan;
        if (setClauses.length > 0) {
            values.push(planId);
            const planRes = await client.query(
                `UPDATE travel_plans
                 SET ${setClauses.join(", ")}, updated_at = NOW()
                 WHERE plan_id = $${idx}
                 RETURNING *`,
                values
            );
            plan = planRes.rows[0];
        } else {
            const planRes = await client.query(
                `SELECT * FROM travel_plans WHERE plan_id = $1`,
                [planId]
            );
            plan = planRes.rows[0];
        }

        if (!plan) {
            await client.query("ROLLBACK");
            return null;
        }

        if (hasPreferenceUpdates) {
            const selectedPreferences = normalizeSelectedPreferences(updates.selected_preferences ?? []);
            await replaceSelectedPreferences(client, planId, selectedPreferences);
        }

        // Handle trip_days adjustments when start_date or end_date changes
        if ((updates.start_date || updates.end_date) && !updates.entries) {
            const startDate = updates.start_date || plan.start_date;
            const endDate = updates.end_date || plan.end_date;

            if (startDate && endDate) {
                // Calculate number of days
                const start = new Date(startDate);
                const end = new Date(endDate);
                const diffTime = Math.abs(end - start);
                const newDayCount = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;

                // Get current trip_days
                const currentDaysRes = await client.query(
                    `SELECT * FROM trip_days WHERE plan_id = $1 ORDER BY day_number`,
                    [planId]
                );
                const currentDayCount = currentDaysRes.rows.length;

                if (newDayCount !== currentDayCount) {
                    if (newDayCount > currentDayCount) {
                        // Add more days
                        for (let i = currentDayCount + 1; i <= newDayCount; i++) {
                            const dayDate = new Date(startDate);
                            dayDate.setDate(dayDate.getDate() + (i - 1));
                            const dayDateStr = dayDate.toISOString().split("T")[0];

                            await client.query(
                                `INSERT INTO trip_days (plan_id, day_number, date)
                                 VALUES ($1, $2, $3)`,
                                [planId, i, dayDateStr]
                            );
                        }
                        logger.debug("Trip days added", { count: newDayCount - currentDayCount });
                    } else {
                        // Remove excess days and their schedule entries
                        const daysToRemove = currentDaysRes.rows.slice(newDayCount);
                        const dayIdsToRemove = daysToRemove.map(d => d.day_id);

                        if (dayIdsToRemove.length > 0) {
                            // Delete schedule_entries for removed days
                            await client.query(
                                `DELETE FROM schedule_entries WHERE day_id = ANY($1)`,
                                [dayIdsToRemove]
                            );

                            // Delete the trip_days
                            await client.query(
                                `DELETE FROM trip_days WHERE day_id = ANY($1)`,
                                [dayIdsToRemove]
                            );

                            logger.debug("Trip days removed", {
                              count: currentDayCount - newDayCount,
                            });
                        }
                    }

                    // Update dates for remaining days
                    const remainingDaysRes = await client.query(
                        `SELECT * FROM trip_days WHERE plan_id = $1 ORDER BY day_number`,
                        [planId]
                    );

                    for (const day of remainingDaysRes.rows) {
                        const dayDate = new Date(startDate);
                        dayDate.setDate(dayDate.getDate() + (day.day_number - 1));
                        const dayDateStr = dayDate.toISOString().split("T")[0];

                        await client.query(
                            `UPDATE trip_days SET date = $1 WHERE day_id = $2`,
                            [dayDateStr, day.day_id]
                        );
                    }
                }
            }
        }

        // If entries are provided, replace all existing entries
        if (updates.entries && Array.isArray(updates.entries)) {
            // Get existing day_ids
            const existingDaysRes = await client.query(
                `SELECT day_id, day_number FROM trip_days WHERE plan_id = $1`,
                [planId]
            );
            const existingDayIds = existingDaysRes.rows.map(row => row.day_id);

            // Snapshot completion status before deleting.
            // Prefer schedule_id matching (entry identity), with a count-based fallback
            // for clients that do not send schedule_id in updates.entries.
            const completionByScheduleId = {};
            const completionQueuesByDayPlace = {};
            if (existingDayIds.length > 0) {
                const dayNumById = {};
                existingDaysRes.rows.forEach(r => { dayNumById[r.day_id] = r.day_number; });

                const completionRes = await client.query(
                    `SELECT schedule_id, place_id, day_id, sequence_order, is_completed, completed_at
                     FROM schedule_entries
                     WHERE day_id = ANY($1)
                     ORDER BY day_id, sequence_order`,
                    [existingDayIds]
                );
                for (const row of completionRes.rows) {
                    if (row.is_completed) {
                        if (row.schedule_id !== null && row.schedule_id !== undefined) {
                            completionByScheduleId[String(row.schedule_id)] = row.completed_at;
                        }
                        const key = `${row.place_id}_${dayNumById[row.day_id]}`;
                        if (!completionQueuesByDayPlace[key]) completionQueuesByDayPlace[key] = [];
                        completionQueuesByDayPlace[key].push(row.completed_at);
                    }
                }

                // Delete existing schedule_entries
                await client.query(
                    `DELETE FROM schedule_entries WHERE day_id = ANY($1)`,
                    [existingDayIds]
                );

                // Delete existing trip_days
                await client.query(
                    `DELETE FROM trip_days WHERE plan_id = $1`,
                    [planId]
                );
            }

            // Group entries by day_number
            const entriesByDay = {};
            for (const entry of updates.entries) {
                const dayNum = entry.day_number;
                if (!entriesByDay[dayNum]) {
                    entriesByDay[dayNum] = [];
                }
                entriesByDay[dayNum].push(entry);
            }

            const createdDays = [];
            const createdEntries = [];

            // Create new trip_days and schedule_entries
            for (const [dayNumber, dayEntries] of Object.entries(entriesByDay)) {
                let dayDate = null;
                const startDate = updates.start_date || plan.start_date;
                if (startDate) {
                    const date = new Date(startDate);
                    date.setDate(date.getDate() + (parseInt(dayNumber) - 1));
                    dayDate = date.toISOString().split("T")[0];
                }

                const dayStartTime = dayEntries[0]?.start_time || null;
                const dayRes = await client.query(
                    `INSERT INTO trip_days (plan_id, day_number, date, start_time)
                     VALUES ($1, $2, $3, $4)
                     RETURNING *`,
                    [planId, parseInt(dayNumber), dayDate, dayStartTime]
                );
                const tripDay = dayRes.rows[0];
                createdDays.push(tripDay);

                for (const entry of dayEntries) {
                    // Restore completion by schedule_id when available.
                    // Fallback consumes from a per-day/per-place queue only for clients
                    // that do not send schedule_id in updates.entries.
                    const completionKey = `${entry.place_id}_${dayNumber}`;
                    const completionQueue = completionQueuesByDayPlace[completionKey];
                    const incomingScheduleId = entry.schedule_id !== null && entry.schedule_id !== undefined
                        ? String(entry.schedule_id)
                        : null;

                    let wasCompleted = false;
                    let completedAt = null;

                    if (
                        incomingScheduleId &&
                        Object.prototype.hasOwnProperty.call(completionByScheduleId, incomingScheduleId)
                    ) {
                        wasCompleted = true;
                        completedAt = completionByScheduleId[incomingScheduleId];
                        if (completionQueue?.length) completionQueue.shift();
                    } else if (!incomingScheduleId && completionQueue?.length) {
                        wasCompleted = true;
                        completedAt = completionQueue.shift();
                    }

                    const entryRes = await client.query(
                        `INSERT INTO schedule_entries (
                            day_id, place_id, sequence_order, notes, dwell_minutes, is_completed, completed_at
                        )
                        VALUES ($1, $2, $3, $4, $5, $6, $7)
                        RETURNING *`,
                        [
                            tripDay.day_id,
                            entry.place_id,
                            entry.sequence_order,
                            entry.notes || null,
                            entry.dwell_minutes || null,
                            wasCompleted,
                            completedAt
                        ]
                    );
                    createdEntries.push(entryRes.rows[0]);
                }
            }

            const selectedPreferences = await getSelectedPreferences(client, planId);

            await client.query("COMMIT");

            return {
                ...attachPreferenceFields(plan, selectedPreferences),
                trip_days: createdDays,
                schedule_entries: createdEntries
            };
        }

        await client.query("COMMIT");

        // Fetch existing days and entries if no new entries provided
        const daysRes = await client.query(
            `SELECT * FROM trip_days WHERE plan_id = $1 ORDER BY day_number`,
            [planId]
        );
        const dayIds = daysRes.rows.map(row => row.day_id);
        
        let entries = [];
        if (dayIds.length > 0) {
            const entriesRes = await client.query(
                `SELECT * FROM schedule_entries WHERE day_id = ANY($1) ORDER BY sequence_order`,
                [dayIds]
            );
            entries = entriesRes.rows;
        }

        const selectedPreferences = await getSelectedPreferences(client, planId);

        return {
            ...attachPreferenceFields(plan, selectedPreferences),
            trip_days: daysRes.rows,
            schedule_entries: entries
        };
    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    } finally {
        client.release();
    }
}

/**
 * Updates a single schedule entry.
 * @param {string} scheduleId - The id of the schedule entry to update
 * @param {object} updates - The fields to update
 * @returns {Promise<object>} - The updated schedule entry
 */
export async function updateScheduleEntry(scheduleId, updates) {
    const client = await pool.connect();

    try {
        const allowedFields = ["place_id", "sequence_order", "notes", "is_completed", "completed_at", "dwell_minutes"];
        const setClauses = [];
        const values = [];
        let idx = 1;

        for (const field of allowedFields) {
            if (updates[field] !== undefined) {
                setClauses.push(`${field} = $${idx}`);
                values.push(updates[field]);
                idx++;
            }
        }

        if (setClauses.length === 0) {
            const res = await client.query(
                `SELECT * FROM schedule_entries WHERE schedule_id = $1`,
                [scheduleId]
            );
            return res.rows[0];
        }

        values.push(scheduleId);
        const res = await client.query(
            `UPDATE schedule_entries
             SET ${setClauses.join(", ")}, updated_at = NOW()
             WHERE schedule_id = $${idx}
             RETURNING *`,
            values
        );

        return res.rows[0];
    } finally {
        client.release();
    }
}

/**
 * Deletes a schedule entry by its id.
 * @param {string} scheduleId - The id of the schedule entry to delete
 * @returns {Promise<{message: string}>} - Confirmation message
 */
export async function deleteScheduleEntry(scheduleId) {
    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        const result = await client.query(
            `DELETE FROM schedule_entries WHERE schedule_id = $1 RETURNING schedule_id`,
            [scheduleId]
        );

        await client.query("COMMIT");

        if (result.rowCount === 0) {
            return { message: "Schedule entry not found" };
        }

        return { message: "Schedule entry deleted successfully" };
    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    } finally {
        client.release();
    }
}