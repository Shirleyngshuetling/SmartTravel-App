import express from "express";
import {
  registerUserHandler,
  loginUserHandler,
} from "../controllers/authController.js";

const router = express.Router();

/**
 * Authentication routes for user registration and login.
 * @author Ethan Williamson
 */

// POST /api/auth/register - Registers a new user with provided credentials
router.post("/register", registerUserHandler);

// POST /api/auth/login - Authenticates user and returns JWT token
router.post("/login", loginUserHandler);

export default router;