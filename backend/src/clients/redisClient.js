import Redis from "ioredis";
import logger from "../utils/logger.js";

const REDIS_HOST = process.env.REDIS_HOST || "redis";
const REDIS_PORT = process.env.REDIS_PORT || 6379;

// Start redis client and connect to the Redis server
const redis = new Redis({
  host: process.env.REDIS_HOST || "redis",
  port: 6379,
});

// On error log error
redis.on("error", (err) => {
  logger.error("Redis client error:", err);
});

// On successful connection log success
redis.on("connect", () => {
    logger.info(`Redis connected to ${REDIS_HOST}:${REDIS_PORT}`);
});

export default redis;