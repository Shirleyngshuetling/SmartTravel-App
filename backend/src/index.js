import express from "express";
import { MongoClient } from "mongodb";
import pkg from "pg";
const { Pool } = pkg;
import cors from 'cors';
import dotenv from 'dotenv'
dotenv.config({path: '../../.env'});

import feedRoutes from "./routes/feed.js";
import authRoutes from "./routes/auth.js";
import destinationRoutes from "./routes/destination.js";
import weatherRoutes from "./routes/weather.js";
import interactionRoutes from "./routes/interactions.js";
import userRoutes from "./routes/user.js";
import travelPlanRoutes from "./routes/travelPlan.js";
import proxyRoutes from "./routes/proxy.js";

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

// Routes

app.use("/api/auth", authRoutes);
app.use("/api/feed", feedRoutes);
app.use("/api/destination", destinationRoutes);
app.use("/api/interactions", interactionRoutes);
app.use("/api/user", userRoutes);
app.use("/api/travelplan", travelPlanRoutes);
app.use("/api/proxy", proxyRoutes);

// Health check 
app.use("/api", weatherRoutes);
app.use("/api/destination", destinationRoutes);
app.use("/api/interactions", interactionRoutes);
app.use("/api/user", userRoutes);
app.use("/api/travelplan", travelPlanRoutes);

// Health check 
app.use("/api", weatherRoutes);
app.get('/', (req, res) => res.send('Backend running!'));

// Start server
app.listen(5000, () => console.log('Server running on port 5000'));
