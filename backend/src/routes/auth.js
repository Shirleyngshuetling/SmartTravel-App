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
 * This authenticates the routes by providing user registration and login endpoints.
 * @author - Ethan Williamson (logic) and Elizabeth Hickmott (docs)
 */
// POST /api/auth/register
router.post("/register", registerUserHandler); //registers new user and expects user details in the request body.

// POST /api/auth/login
router.post("/login", loginUserHandler); //logs the existing user in using the provided credentials (returns a jwt token on success)

// POST /api/auth/reset-password
router.post("/reset-password", resetPasswordHandler); //handles password reset requests (expects email in the request body and sends a password reset email if the user exists)

// POST /api/auth/update-email
router.post("/update-email", authenticateToken, updateEmailHandler); //handles email update requests (expects userId and newEmail in the request body, updates the email if the user exists)
export default router;