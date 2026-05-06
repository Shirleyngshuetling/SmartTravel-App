import express from "express";
import {
  proxyHandler,
} from "../controllers/proxyController.js";

/**
 * Image proxy routes for fetching and caching external resources.
 * @author Ethan Williamson
 */
const router = express.Router();

// GET /api/proxy/image - Proxies Wikimedia image requests with caching
router.get("/image", proxyHandler);

export default router;
