import express from "express";
import {
  authenticateToken,
} from "../middleware/authMiddleware.js";

import {
  getUserProfileHandler,
  updateUserProfileHandler,
} from "../controllers/userController.js";

/**
 * User routes for profile management.
 * @author Ethan Williamson
 */
const router = express.Router();

// GET /api/user/profile - Returns logged-in user's profile data
router.get("/profile", authenticateToken, getUserProfileHandler);

// PATCH /api/user/profile - Updates logged-in user's profile data
router.patch("/profile", authenticateToken, updateUserProfileHandler);

export default router;
