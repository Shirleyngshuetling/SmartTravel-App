import pg from "pg";
import logger from '../utils/logger.js';

const { Pool } = pg;

const PG_URI =
  process.env.PG_URI || "postgres://admin:admin@postgres:5432/smarttravel";

const pool = new Pool({
  connectionString: PG_URI,
});

pool.on("error", (err) => {
  logger.error('Postgres error', { error: err && err.message, stack: err && err.stack });
});

export default pool;
