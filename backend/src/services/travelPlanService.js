import pool from "../utils/pgClient.js";

/*
travel_plans
plan_id, user_id, plan_name, city_id, start_date, end_date, number_of_travelers, budget_range, plan_status, created_at, updated_at
*/

/**
 * This function creates a new travel plan for a user.
 * @param userId - the user id of the user creating the plan
 * @param planDetails - details of the travel plan
 * @returns {Promise<*>} - create a new travel plan with all fields including plan_id
 * @author - Ethan Williamson (logic) and Elizabeth Hickmott (docs)
 */
export async function createTravelPlan(userId, planDetails) {
    const client = await pool.connect();
    let res;

    try {
        res = await client.query(
            `INSERT INTO travel_plans (user_id, plan_name, city_id, start_date, end_date, number_of_travelers, budget_range, plan_status, created_at, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW(), NOW())
             RETURNING plan_id, user_id, plan_name, city_id, start_date, end_date, number_of_travelers, budget_range, plan_status, created_at, updated_at`,
            [
                userId, planDetails.plan_name, planDetails.city_id, planDetails.start_date, planDetails.end_date, planDetails.number_of_travelers, planDetails.budget_range, planDetails.plan_status
            ]
        );
    } finally {
        client.release();
    }

    return res.rows[0];
}

/**
 * This function retrieve a travel plan by its id!
 * @param planId - the id of the travel plan
 * @returns {Promise<*>} - the travel plan details or null if not found.
 * @author - Ethan Williamson (logic) and Elizabeth Hickmott (docs)
 */
export async function getTravelPlan(planId) {
    const client = await pool.connect();
    let res;

    try {
        res = await client.query(
            `SELECT plan_id, user_id, plan_name, city_id, start_date, end_date, number_of_travelers, budget_range, plan_status, created_at, updated_at
             FROM travel_plans
             WHERE plan_id = $1`,
            [planId]
        );
    } finally {
        client.release();
    }

    return res.rows[0];
}

/**
 * This function deletes a travel plan by its ID.
 * @param planId - od of the travel plan
 * @returns {Promise<{message: string}>} - the confirmation message
 * @author - Ethan Williamson (logic) and Elizabeth Hickmott (docs)
 */
export async function deleteTravelPlan(planId) {
    const client = await pool.connect();

    try {
        await client.query(
            `DELETE FROM travel_plans
             WHERE plan_id = $1`,
            [planId]
        );
    } finally {
        client.release();
    }

    return { message: "Travel plan deleted successfully" };
}

export async function updateTravelPlan(planId, updates) {
    const client = await pool.connect();
    const fields = [];
    const values = [];
    let idx = 1;

    for (const [key, value] of Object.entries(updates)) {
        fields.push(`${key} = $${idx}`);
        values.push(value);
        idx++;
    }

    values.push(planId);

    const query = `
        UPDATE travel_plans
        SET ${fields.join(", ")}, updated_at = NOW()
        WHERE plan_id = $${idx}
        RETURNING plan_id, user_id, plan_name, city_id, start_date, end_date, number_of_travelers, budget_range, plan_status, created_at, updated_at
    `;

    let res;
    try {
        res = await client.query(query, values);
    } finally {
        client.release();
    }

    return res.rows[0];
}