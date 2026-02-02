import {
    getTravelPlan,
    createTravelPlan,
    deleteTravelPlan,
    updateTravelPlan
} from "../services/travelPlanService.js";

/**
 * This function will retrieve a single travel plan by id using the travel plan service
 * @param req - express request object
 * @param res - express response object
 * @returns {Promise<void>} - travel plan data or an error response
 * @author - Ethan Williamson (logic) and ELizabeth Hickmott (psyeh8 - documentation)
 */
export async function getTravelPlanHandler(req, res) {
    // Implementation for getting a travel plan
}

/**
 * This function creates a new travel plan using data provided in the request body.
 * @param req - express request object
 * @param res - express response object
 * @returns {Promise<void>} - travel plan or an error response
 * @author - Ethan Williamson (logic) and ELizabeth Hickmott (psyeh8 - documentation)
 */
export async function createTravelPlanHandler(req, res) {
    // Implementation for creating a travel plan
}

/**
 * This function deletes an existing travel plan by its ID.
 * @param req - express request object
 * @param res - express response object
 * @returns {Promise<void>} - a success message or an error response.
 * @author - Ethan Williamson (logic) and ELizabeth Hickmott (psyeh8 - documentation)
 */
export async function deleteTravelPlanHandler(req, res) {
    // Implementation for deleting a travel plan
}

/**
 * This function updates a travel plan with new data provided in the request body.
 * @param req - express request object
 * @param res - express response object
 * @returns {Promise<void>} - updated travel plan or an error response.
 * @author - Ethan Williamson (logic) and ELizabeth Hickmott (psyeh8 - documentation)
 */
export async function updateTravelPlanHandler(req, res) {
    // Implementation for updating a travel plan
}


/*

{
user id
plan name
city id
start date
end date
wants... (list of tags decided by photo cards)

(list of entries)
    [
        day number
        tripbag id
        place id
        sequence order
        notes
    ]
}

*/