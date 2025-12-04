import Redis from "ioredis";
import logger from './logger.js';

// Use environment variables, defaulting to Docker Compose defaults
const REDIS_HOST = process.env.REDIS_HOST || "redis";
const REDIS_PORT = process.env.REDIS_PORT || 6379;

// 1. Instantiation immediately starts connection
const redis = new Redis({
  host: process.env.REDIS_HOST || "redis",  // <--- not localhost
  port: 6379,
});

// 2. Keep the robust error handler
redis.on("error", (err) => {
  // Log the error but allow ioredis's internal reconnect logic to handle it
  logger.error('Redis client error', { error: err && err.message, stack: err && err.stack });
});

// Optional: Add a success log
redis.on("connect", () => {
  logger.info(`Redis connected to ${REDIS_HOST}:${REDIS_PORT}`);
});

// 3. Export the client immediately (no blocking Top-Level await)
export default redis;

// NOTE: You don't need the explicit redis.connect() unless you used lazyConnect.