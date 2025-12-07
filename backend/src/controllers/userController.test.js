import request from "supertest";
import jwt from "jsonwebtoken";
import express from "express";
import userRoutes from "../routes/userRoutes.js";
import { authenticateToken } from "../middleware/authMiddleware.js";

//Need this to mock the parsing into the app
const app = express();
app.use(express.json());

//Using the user routes.
app.use("/api/user", userRoutes);