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


describe("authMiddleware tests", () => {
    //Mocking the user as a logged-in user
    const testUser = {user_id: 1, username: "testUser"};
    //Test the jsn token
    const jsn = process.env.JWT_SECRET || "yuH?H/68Gd#vg%2";
})
