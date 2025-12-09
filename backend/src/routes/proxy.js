import express from "express";
import {
    proxyHandler
} from "../controllers/proxyController.js";

/**
 * This file includes the proxy routes
 * @author Ethan Williamson (logic) and Elizabeth Hickmott (docs)
 */
const router = express.Router();

// Proxy endpoint for Wikimedia images
router.get("/image", proxyHandler); //Proxies an image URL

export default router;
