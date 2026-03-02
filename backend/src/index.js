import express from "express";
import { MongoClient } from "mongodb";
import pkg from "pg";
const { Pool } = pkg;
import cors from 'cors';
import dotenv from 'dotenv'
dotenv.config({path: '../../.env'});
import morgan from 'morgan';
import logger from './utils/logger.js';
import requestId from './middleware/requestId.js';

import feedRoutes from "./routes/feed.js";
import authRoutes from "./routes/auth.js";
import destinationRoutes from "./routes/destination.js";
import weatherRoutes from "./routes/weather.js";
import interactionRoutes from "./routes/interactions.js";
import userRoutes from "./routes/user.js";
import travelPlanRoutes from "./routes/travelPlan.js";
import proxyRoutes from "./routes/proxy.js";
import tripbagRoutes from "./routes/tripbag.js";
import aiInsightsRoutes from "./routes/aiInsights.js";
import otpRoutes from "./routes/otp.js";
import profileImageRoutes from "./routes/profileImage.js";

// Mongo client
export const mongoClient = new MongoClient("mongodb://mongo:27017");

// Postgres pool
export const pgPool = new Pool({
  host: "postgres",
  user: "admin",
  password: "admin",
  database: "smarttravel",
  port: 5432,
});

const app = express();
app.use(cors());
app.use(express.json({limit: '10mb'})); // Increase payload limit for profile image uploads

// Request id middleware (adds req.requestId and req.log)
app.use(requestId);

// HTTP request logging: pipe morgan output into our Winston logger
app.use(morgan('combined', {
  stream: {
    write: (message) => logger.info(message.trim())
  }
}));


// Routes
//Authentication endpoints
app.use("/api/auth", authRoutes);

// Feed endpoints (recommended / trending)
app.use("/api/feed", feedRoutes);

// Destination details and search endpoints
app.use("/api/destination", destinationRoutes);

// User interaction endpoints (wishlist, likes, views)
app.use("/api/interactions", interactionRoutes);

// User profile, wishlist, and onboarding
app.use("/api/user", userRoutes);

// Travel plan endpoints (CRUD for travel plans)
app.use("/api/travelplan", travelPlanRoutes);

// Proxy endpoint (for Wikimedia images)
app.use("/api/proxy", proxyRoutes);

// Weather data endpoints
app.use("/api/weather", weatherRoutes);

// Tripbag endpoints (specialized wishlist/tripbag)
app.use("/api/tripbag", tripbagRoutes);

// AI Insights endpoints (LLM-powered place insights)
app.use("/api/insights", aiInsightsRoutes);

// OTP endpoints (password recovery)
app.use("/api/otp", otpRoutes);

// Profile Image endpoints
app.use("/api/profile-image", profileImageRoutes);
// Health check 
app.get('/', (req, res) => res.send('Backend running!'));

// Start server only if not in test environment
if (process.env.NODE_ENV !== 'test') {
  app.listen(5000, () => logger.info('Server running on port 5000'));
}

export default app;
