import express from "express";
import {
    registerUserHandler,
    loginUserHandler,
    resetPasswordHandler,
    updateEmailHandler
} from "../controllers/authController.js";
import { authenticateToken } from "../middleware/authMiddleware.js"; //Used to protect routes that require authentication (with JWT authentication)
const router = express.Router();

/**
 * Authentication routes for user registration and login.
 * @author Ethan Williamson
 */

// POST /api/auth/register - Registers a new user with provided credentials
router.post("/register", registerUserHandler);

// POST /api/auth/login - Authenticates user and returns JWT token
router.post("/login", loginUserHandler);

// POST /api/auth/reset-password
router.post("/reset-password", resetPasswordHandler); //handles password reset requests (expects email in the request body and sends a password reset email if the user exists)

// POST /api/auth/update-email
router.post("/update-email", authenticateToken, updateEmailHandler); //handles email update requests (expects userId and newEmail in the request body, updates the email if the user exists)
export default router;