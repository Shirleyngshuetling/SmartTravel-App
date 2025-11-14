import express from "express";
import {
  weatherHandler
} from "../controllers/weatherController.js";
const router = express.Router();

// GET api/weather/current
router.get("/weather/current", weatherHandler);

export default router;