import request from "supertest";
import jwt from "jsonwebtoken";
import { authenticateToken } from "../middleware/authMiddleware.js";
import express from "express"; // To mock the app

// Create a mock Express app for testing the middleware
const app = express();

//This helps to protect the route as it can only be accessible with a valid token.
app.get("/protected", authenticateToken, (req, res) => {
    res.json({message: "Authenticated!", user: req.user});
})


