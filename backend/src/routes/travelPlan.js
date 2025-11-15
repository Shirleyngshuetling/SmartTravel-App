import express from "express";
import {
    getTravelPlanHandler,
    createTravelPlanHandler,
    deleteTravelPlanHandler,
    updateTravelPlanHandler
} from "../controllers/travelPlanController.js";

const router = express.Router();

// GET /api/travelplan
router.get("/", getTravelPlanHandler);

// POST /api/travelplan/create
router.post("/create", createTravelPlanHandler);

// DELETE /api/travelplan/delete
router.delete("/delete", deleteTravelPlanHandler);

// PATCH /api/travelplan/update
router.patch("/update", updateTravelPlanHandler);

export default router;

/*
| :---- | :---- | :---- |
| GET | /api/travelplan | Will take a plan id and get the details of it |
| POST | /api/travelplan/create | Will take details of a travel plan and add it to the DB |
| DELETE | /api/travelplan/delete | Will take a plan id and delete it |
| PATCH | /api/travelplan/update | Will make modifications to an already existing travel plan |
*/