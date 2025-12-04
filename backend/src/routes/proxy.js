import express from "express";
import { proxyHandler } from "../controllers/proxyController.js";

const router = express.Router();

// Proxy endpoint for Wikimedia images
router.get("/image", proxyHandler);

export default router;
