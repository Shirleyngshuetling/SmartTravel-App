import logger from "../utils/logger.js";
import {
  createTravelPlan,
  deleteTravelPlan,
  updateTravelPlan,
  updateScheduleEntry,
  deleteScheduleEntry,
  getUserTravelPlans,
  getTravelPlan,
} from "../services/travelPlanService.js";

/**
 * Retrieves all travel plans for a user.
 * @param {Object} req - Express request object (expects userId in query or params)
 * @param {Object} res - Express response object
 * @returns {Promise<void>} Array of travel plans or error response
 * @author Ethan Williamson
 */
export async function getUserPlansHandler(req, res) {
  try {
    const userId = req.user?.user_id || req.query.user_id || req.params.userId;

    if (!userId) {
      return res.status(400).json({ error: "user_id is required" });
    }

    const plans = await getUserTravelPlans(userId);
    res.status(200).json(plans);
  } catch (error) {
    logger.error("Error fetching user travel plans", { error: error.message });
    res.status(500).json({ error: "Failed to fetch travel plans" });
  }
}

/**
 * Retrieves a single travel plan with complete trip days and schedule entries.
 * @param {Object} req - Express request object (expects planId in params)
 * @param {Object} res - Express response object
 * @returns {Promise<void>} Travel plan data with trip_days, schedule_entries, and place metadata or error response
 * @author Ethan Williamson
 */
export async function getTravelPlanHandler(req, res) {
  try {
    const { planId } = req.params;

    if (!planId) {
      return res.status(400).json({ error: "planId is required" });
    }

    const plan = await getTravelPlan(planId);

    if (!plan) {
      return res.status(404).json({ error: "Travel plan not found" });
    }

    res.status(200).json(plan);
  } catch (error) {
    logger.error("Error fetching travel plan", { error: error.message });
    res.status(500).json({ error: "Failed to fetch travel plan" });
  }
}

/**
 * Creates a new travel plan with specified details and schedule entries.
 * @param {Object} req - Express request object with body containing:
 *   - plan_name: string
 *   - city_id or city: string (one is required)
 *   - start_date: string
 *   - end_date: string
 *   - wants_chill_cafe, wants_dining_nightlife, etc.: boolean preferences
 *   - entries: array of schedule entry objects
 * @param {Object} res - Express response object
 * @returns {Promise<void>} Created travel plan or error response
 * @author Ethan Williamson
 */
export async function createTravelPlanHandler(req, res) {
  try {
    const user_id = req.user.user_id;
    const planDetails = req.body;

    if (!user_id) {
      return res.status(400).json({ error: "user_id is required" });
    }

    if (!planDetails.city_id && !planDetails.city) {
      return res.status(400).json({ error: "city_id or city name is required" });
    }

    const plan = await createTravelPlan(user_id, planDetails);
    res.status(201).json(plan);
  } catch (error) {
    logger.error("Error creating travel plan", { error: error.message });

    if (error.message && error.message.includes("City not found")) {
      return res.status(400).json({ error: error.message });
    }

    res.status(500).json({ error: "Failed to create travel plan" });
  }
}

/**
 * Deletes an existing travel plan by ID.
 * @param {Object} req - Express request object (expects planId in params)
 * @param {Object} res - Express response object
 * @returns {Promise<void>} Success message or error response
 * @author Ethan Williamson
 */
export async function deleteTravelPlanHandler(req, res) {
  try {
    const { planId } = req.params;

    if (!planId) {
      return res.status(400).json({ error: "planId is required" });
    }

    const result = await deleteTravelPlan(planId);
    res.status(200).json(result);
  } catch (error) {
    logger.error("Error deleting travel plan", { error: error.message });
    res.status(500).json({ error: "Failed to delete travel plan" });
  }
}

/**
 * Updates an existing travel plan with provided data.
 * @param {Object} req - Express request object (expects planId in params, updates in body)
 * @param {Object} res - Express response object
 * @returns {Promise<void>} Updated travel plan or error response
 * @author Ethan Williamson
 */
export async function updateTravelPlanHandler(req, res) {
  try {
    const { planId } = req.params;
    const updates = req.body;

    if (!planId) {
      return res.status(400).json({ error: "planId is required" });
    }

    const plan = await updateTravelPlan(planId, updates);

    if (!plan) {
      return res.status(404).json({ error: "Travel plan not found" });
    }

    res.status(200).json(plan);
  } catch (error) {
    logger.error("Error updating travel plan", { error: error.message });
    res.status(500).json({ error: "Failed to update travel plan" });
  }
}

/**
 * Updates a schedule entry within a travel plan.
 * @param {Object} req - Express request object (expects scheduleId in params, updates in body)
 * @param {Object} res - Express response object
 * @returns {Promise<void>} Updated schedule entry or error response
 * @author Ethan Williamson
 */
export async function updateScheduleEntryHandler(req, res) {
  try {
    const { scheduleId } = req.params;
    const updates = req.body;

    if (!scheduleId) {
      return res.status(400).json({ error: "scheduleId is required" });
    }

    const entry = await updateScheduleEntry(scheduleId, updates);

    if (!entry) {
      return res.status(404).json({ error: "Schedule entry not found" });
    }

    res.status(200).json(entry);
  } catch (error) {
    logger.error("Error updating schedule entry", { error: error.message });
    res.status(500).json({ error: "Failed to update schedule entry" });
  }
}

/**
 * Deletes a schedule entry by ID.
 * @param {Object} req - Express request object (expects scheduleId in params)
 * @param {Object} res - Express response object
 * @returns {Promise<void>} Success message or error response
 * @author Ethan Williamson
 */
export async function deleteScheduleEntryHandler(req, res) {
  try {
    const { scheduleId } = req.params;

    if (!scheduleId) {
      return res.status(400).json({ error: "scheduleId is required" });
    }

    const result = await deleteScheduleEntry(scheduleId);
    res.status(200).json(result);
  } catch (error) {
    logger.error("Error deleting schedule entry", { error: error.message });
    res.status(500).json({ error: "Failed to delete schedule entry" });
  }
}