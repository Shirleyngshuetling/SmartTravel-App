import pool from "../utils/pgClient.js";

/**
 * Gets all travel plans for a user with city names, trip_days, and schedule_entries.
 * @param {string} userId - The user id to get plans for
 * @returns {Promise<Array>} - Array of travel plans with nested trip_days and schedule_entries
 */
export async function getUserTravelPlans(userId) {
    const client = await pool.connect();

    try {
        // Get all travel plans for user
        const plansRes = await client.query(
            `SELECT tp.*, c.city_name, c.country
             FROM travel_plans tp
             LEFT JOIN cities c ON tp.city_id = c.city_id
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
                        poi.lat,
                        poi.lon,
                        poi.image_urls,
                        poi.category,
                        poi.typical_duration_minutes,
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
            `SELECT tp.*, c.city_name, c.country
             FROM travel_plans tp
             LEFT JOIN cities c ON tp.city_id = c.city_id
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
                    poi.lat,
                    poi.lon,
                    poi.image_urls,
                    poi.category,
                    poi.category_type,
                    poi.typical_duration_minutes,
                    poi.tags,
                    poi.description,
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

        // Insert the travel plan
        const planRes = await client.query(
            `INSERT INTO travel_plans (
                user_id, plan_name, city_id, start_date, end_date,
                wants_chill_cafe, wants_dining_nightlife, wants_art_history,
                wants_entertainment, wants_nature, wants_shopping,
                wants_accommodation, wants_attractions
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
            RETURNING *`,
            [
                userId,
                planDetails.plan_name,
                cityId,
                planDetails.start_date,
                planDetails.end_date,
                planDetails.wants_chill_cafe || false,
                planDetails.wants_dining_nightlife || false,
                planDetails.wants_art_history || false,
                planDetails.wants_entertainment || false,
                planDetails.wants_nature || false,
                planDetails.wants_shopping || false,
                planDetails.wants_accommodation || false,
                planDetails.wants_attractions || false
            ]
        );

        const plan = planRes.rows[0];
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
                const dayRes = await client.query(
                    `INSERT INTO trip_days (plan_id, day_number, date)
                     VALUES ($1, $2, $3)
                     RETURNING *`,
                    [plan.plan_id, parseInt(dayNumber), dayDate]
                );
                const tripDay = dayRes.rows[0];
                createdDays.push(tripDay);

                // Insert schedule_entries for this day
                for (const entry of dayEntries) {
                    const entryRes = await client.query(
                        `INSERT INTO schedule_entries (
                            day_id, tripbag_id, place_id, sequence_order, notes
                        )
                        VALUES ($1, $2, $3, $4, $5)
                        RETURNING *`,
                        [
                            tripDay.day_id,
                            entry.tripbag_id || null,
                            entry.place_id,
                            entry.sequence_order,
                            entry.notes || null
                        ]
                    );
                    createdEntries.push(entryRes.rows[0]);
                }
            }
        }

        await client.query("COMMIT");

        return {
            ...plan,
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

        // Get all day_ids for this plan to delete schedule_links
        const daysRes = await client.query(
            `SELECT day_id FROM trip_days WHERE plan_id = $1`,
            [planId]
        );
        const dayIds = daysRes.rows.map(row => row.day_id);

        if (dayIds.length > 0) {
            // Delete schedule_links associated with schedule_entries of this plan
            await client.query(
                `DELETE FROM schedule_links
                 WHERE from_schedule_id IN (
                     SELECT schedule_id FROM schedule_entries WHERE day_id = ANY($1)
                 )
                 OR to_schedule_id IN (
                     SELECT schedule_id FROM schedule_entries WHERE day_id = ANY($1)
                 )`,
                [dayIds]
            );
        }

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

        // Build dynamic update for travel_plans table
        const planFields = [
            "plan_name", "city_id", "start_date", "end_date",
            "wants_chill_cafe", "wants_dining_nightlife", "wants_art_history",
            "wants_entertainment", "wants_nature", "wants_shopping",
            "wants_accommodation", "wants_attractions"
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
                        console.log(`[TRIP_DAYS] Added ${newDayCount - currentDayCount} new days`);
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

                            console.log(`[TRIP_DAYS] Removed ${currentDayCount - newDayCount} days and their entries`);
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
                `SELECT day_id FROM trip_days WHERE plan_id = $1`,
                [planId]
            );
            const existingDayIds = existingDaysRes.rows.map(row => row.day_id);

            if (existingDayIds.length > 0) {
                // Delete schedule_links for existing entries
                await client.query(
                    `DELETE FROM schedule_links
                     WHERE from_schedule_id IN (
                         SELECT schedule_id FROM schedule_entries WHERE day_id = ANY($1)
                     )
                     OR to_schedule_id IN (
                         SELECT schedule_id FROM schedule_entries WHERE day_id = ANY($1)
                     )`,
                    [existingDayIds]
                );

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

                const dayRes = await client.query(
                    `INSERT INTO trip_days (plan_id, day_number, date)
                     VALUES ($1, $2, $3)
                     RETURNING *`,
                    [planId, parseInt(dayNumber), dayDate]
                );
                const tripDay = dayRes.rows[0];
                createdDays.push(tripDay);

                for (const entry of dayEntries) {
                    const entryRes = await client.query(
                        `INSERT INTO schedule_entries (
                            day_id, tripbag_id, place_id, sequence_order, notes
                        )
                        VALUES ($1, $2, $3, $4, $5)
                        RETURNING *`,
                        [
                            tripDay.day_id,
                            entry.tripbag_id || null,
                            entry.place_id,
                            entry.sequence_order,
                            entry.notes || null
                        ]
                    );
                    createdEntries.push(entryRes.rows[0]);
                }
            }

            await client.query("COMMIT");

            return {
                ...plan,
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

        return {
            ...plan,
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
 * Creates a link between two schedule entries.
 * @param {string} fromScheduleId - The source schedule entry id
 * @param {string} toScheduleId - The destination schedule entry id
 * @returns {Promise<object>} - The created schedule link
 */
export async function createScheduleLink(fromScheduleId, toScheduleId) {
    const client = await pool.connect();

    try {
        const res = await client.query(
            `INSERT INTO schedule_links (from_schedule_id, to_schedule_id)
             VALUES ($1, $2)
             RETURNING *`,
            [fromScheduleId, toScheduleId]
        );
        return res.rows[0];
    } finally {
        client.release();
    }
}

/**
 * Deletes a schedule link by its id.
 * @param {string} linkId - The id of the schedule link to delete
 * @returns {Promise<{message: string}>} - Confirmation message
 */
export async function deleteScheduleLink(linkId) {
    const client = await pool.connect();

    try {
        const result = await client.query(
            `DELETE FROM schedule_links WHERE link_id = $1 RETURNING link_id`,
            [linkId]
        );

        if (result.rowCount === 0) {
            return { message: "Schedule link not found" };
        }

        return { message: "Schedule link deleted successfully" };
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
        const allowedFields = ["tripbag_id", "place_id", "sequence_order", "notes", "is_completed"];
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

        // Delete associated schedule_links first
        await client.query(
            `DELETE FROM schedule_links
             WHERE from_schedule_id = $1 OR to_schedule_id = $1`,
            [scheduleId]
        );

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