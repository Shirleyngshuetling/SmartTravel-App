import express from "express";
import { registerUserHandler, loginUserHandler } from "../controllers/authController.js";


const router = express.Router();

// POST /api/auth/register
router.post("/register", registerUserHandler);

// POST /api/auth/login
router.post("/login", loginUserHandler);

export default router;