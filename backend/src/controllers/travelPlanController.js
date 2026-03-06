import {
    createTravelPlan,
    deleteTravelPlan,
    updateTravelPlan,
    createScheduleLink,
    deleteScheduleLink,
    updateScheduleEntry,
    deleteScheduleEntry,
    getUserTravelPlans,
    getTravelPlan
} from "../services/travelPlanService.js";

/**
 * This function retrieves all travel plans for a user
 * @param req - express request object (expects userId in query or params)
 * @param res - express response object
 * @returns {Promise<void>} - array of travel plans or an error response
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
        console.error("Error fetching user travel plans:", error);
        res.status(500).json({ error: "Failed to fetch travel plans" });
    }
}

/**
 * This function will retrieve a single travel plan by id with complete trip_days and schedule_entries
 * @param req - express request object (expects planId in params)
 * @param res - express response object
 * @returns {Promise<void>} - travel plan data with trip_days, schedule_entries, and place metadata or an error response
 * @author - Ethan Williamson (logic) and ELizabeth Hickmott (psyeh8 - documentation)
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
        console.error("Error fetching travel plan:", error);
        res.status(500).json({ error: "Failed to fetch travel plan" });
    }
}

/**
 * This function creates a new travel plan using data provided in the request body.
 * Expected body format:
 * {
 *   user_id: string,
 *   plan_name: string,
 *   city_id: string (optional if city is provided),
 *   city: string (optional - city name, used to lookup city_id if not provided),
 *   start_date: string,
 *   end_date: string,
 *   wants_chill_cafe: boolean,
 *   wants_dining_nightlife: boolean,
 *   wants_art_history: boolean,
 *   wants_entertainment: boolean,
 *   wants_nature: boolean,
 *   wants_shopping: boolean,
 *   wants_accommodation: boolean,
 *   wants_attractions: boolean,
 *   entries: [
 *     {
 *       day_number: number,
 *       tripbag_id: string (optional),
 *       place_id: string,
 *       sequence_order: number,
 *       notes: string (optional)
 *     }
 *   ]
 * }
 * @param req - express request object
 * @param res - express response object
 * @returns {Promise<void>} - travel plan or an error response
 * @author - Ethan Williamson (logic) and ELizabeth Hickmott (psyeh8 - documentation)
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
        console.error("Error creating travel plan:", error);
        
        // Handle city not found error
        if (error.message && error.message.includes("City not found")) {
            return res.status(400).json({ error: error.message });
        }
        res.status(500).json({ error: "Failed to create travel plan" });
    }
}

/**
 * This function deletes an existing travel plan by its ID.
 * @param req - express request object
 * @param res - express response object
 * @returns {Promise<void>} - a success message or an error response.
 * @author - Ethan Williamson (logic) and ELizabeth Hickmott (psyeh8 - documentation)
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
        console.error("Error deleting travel plan:", error);
        res.status(500).json({ error: "Failed to delete travel plan" });
    }
}

/**
 * This function updates a travel plan with new data provided in the request body.
 * @param req - express request object
 * @param res - express response object
 * @returns {Promise<void>} - updated travel plan or an error response.
 * @author - Ethan Williamson (logic) and ELizabeth Hickmott (psyeh8 - documentation)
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
        console.error("Error updating travel plan:", error);
        res.status(500).json({ error: "Failed to update travel plan" });
    }
}

/**
 * Creates a link between two schedule entries.
 * @param req - express request object
 * @param res - express response object
 * @returns {Promise<void>} - created schedule link or an error response
 */
export async function createScheduleLinkHandler(req, res) {
    try {
        const { from_schedule_id, to_schedule_id } = req.body;

        if (!from_schedule_id || !to_schedule_id) {
            return res.status(400).json({ error: "from_schedule_id and to_schedule_id are required" });
        }

        const link = await createScheduleLink(from_schedule_id, to_schedule_id);
        res.status(201).json(link);
    } catch (error) {
        console.error("Error creating schedule link:", error);
        res.status(500).json({ error: "Failed to create schedule link" });
    }
}

/**
 * Deletes a schedule link by its ID.
 * @param req - express request object
 * @param res - express response object
 * @returns {Promise<void>} - success message or an error response
 */
export async function deleteScheduleLinkHandler(req, res) {
    try {
        const { linkId } = req.params;

        if (!linkId) {
            return res.status(400).json({ error: "linkId is required" });
        }

        const result = await deleteScheduleLink(linkId);
        res.status(200).json(result);
    } catch (error) {
        console.error("Error deleting schedule link:", error);
        res.status(500).json({ error: "Failed to delete schedule link" });
    }
}

/**
 * Updates a schedule entry.
 * @param req - express request object
 * @param res - express response object
 * @returns {Promise<void>} - updated schedule entry or an error response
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
        console.error("Error updating schedule entry:", error);
        res.status(500).json({ error: "Failed to update schedule entry" });
    }
}

/**
 * Deletes a schedule entry by its ID.
 * @param req - express request object
 * @param res - express response object
 * @returns {Promise<void>} - success message or an error response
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
        console.error("Error deleting schedule entry:", error);
        res.status(500).json({ error: "Failed to delete schedule entry" });
    }
}

// expected json format
/*
{
  "user_id": "id",
  "plan_name": "My Trip",
  "city_id": "id",
  "start_date": "2026-03-01",
  "end_date": "2026-03-05",
  "wants_chill_cafe": true,
  "wants_dining_nightlife": false,
  "wants_art_history": true,
  "entries": [
    {
      "day_number": 1,
      "tripbag_id": "id",
      "place_id": "id",
      "sequence_order": 1,
      "notes": "optional notes"
    }
  ]
}
  */