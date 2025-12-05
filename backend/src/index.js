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
app.use(express.json());

// Request id middleware (adds req.requestId and req.log)
app.use(requestId);

// HTTP request logging: pipe morgan output into our Winston logger
app.use(morgan('combined', {
  stream: {
    write: (message) => logger.info(message.trim())
  }
}));

// Routes
app.use("/api/auth", authRoutes);
app.use("/api/feed", feedRoutes);
app.use("/api/destination", destinationRoutes);
app.use("/api/interactions", interactionRoutes);
app.use("/api/user", userRoutes);
app.use("/api/travelplan", travelPlanRoutes);
app.use("/api/proxy", proxyRoutes);
app.use("/api/weather", weatherRoutes);
app.use("/api/tripbag", tripbagRoutes);

// Health check 
app.get('/', (req, res) => res.send('Backend running!'));

// Start server
app.listen(5000, () => logger.info('Server running on port 5000'));
