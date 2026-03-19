import pg from "pg";
import logger from '../utils/logger.js';

const { Pool } = pg;

const PG_URI =
  process.env.PG_URI || "postgres://admin:admin@postgres:5432/smarttravel";

// Create a connection pool to the PostgreSQL database
const pool = new Pool({
  connectionString: PG_URI,
});

// Handle connection errors by logging them
pool.on("error", (err) => {
  logger.error('Postgres error', { error: err && err.message, stack: err && err.stack });
});

// Log successful connection
pool.on("connect", () => {
  logger.info('PostgreSQL connected');
});

export default pool;
