import express from "express";
import {
    registerUserHandler,
    loginUserHandler
} from "../controllers/authController.js";


const router = express.Router();

/**
 * This authenticates the routes by providing user registration and login endpoints.
 * @author - Ethan Williamson (logic) and Elizabeth Hickmott (docs)
 */
// POST /api/auth/register
router.post("/register", registerUserHandler); //registers new user and expects user details in the request body.

// POST /api/auth/login
router.post("/login", loginUserHandler); //logs the existing user in using the provided credentials (returns a jwt token on success)

export default router;