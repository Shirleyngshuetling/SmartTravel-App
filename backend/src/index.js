import express from "express";
import feedRoutes from "./routes/feed.js";
import { MongoClient } from "mongodb";
import pkg from "pg";

const { Pool } = pkg;

const app = express();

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

// Routes
app.use("/api/feed", feedRoutes);
app.get('/', (req, res) => res.send('Backend running!'));

// Start server
app.listen(5000, () => console.log('Server running on port 5000'));
