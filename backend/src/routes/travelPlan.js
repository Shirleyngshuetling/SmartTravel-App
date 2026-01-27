import express from "express";
import {
    getTravelPlanHandler,
    createTravelPlanHandler,
    deleteTravelPlanHandler,
    updateTravelPlanHandler
} from "../controllers/travelPlanController.js";

/**
 * This file includes the travel plan routes.
 * @author Ethan Williamson (logic) and Elizabeth Hickmott (docs)
 */
const router = express.Router();

// GET /api/travelplan
router.get("/", getTravelPlanHandler); //Retrieves a travel plan by ID.

// POST /api/travelplan/create
router.post("/create", createTravelPlanHandler); //Creates a new travel plan with details provided in the request body.

// DELETE /api/travelplan/delete
router.delete("/delete", deleteTravelPlanHandler); //Deletes an existing travel plan by its ID.

// PATCH /api/travelplan/update
router.patch("/update", updateTravelPlanHandler); // Updates an existing travel plan with new data.

export default router;

/*
| :---- | :---- | :---- |
| GET | /api/travelplan | Will take a plan id and get the details of it |
| POST | /api/travelplan/create | Will take details of a travel plan and add it to the DB |
| DELETE | /api/travelplan/delete | Will take a plan id and delete it |
| PATCH | /api/travelplan/update | Will make modifications to an already existing travel plan |
*/