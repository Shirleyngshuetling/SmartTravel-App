import request from "supertest";
import jwt from "jsonwebtoken";
import express from "express";
import userRoutes from "../routes/userRoutes.js";
import { authenticateToken } from "../middleware/authMiddleware.js";
