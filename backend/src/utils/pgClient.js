import pg from "pg";

const { Pool } = pg;

const PG_URI =
  process.env.PG_URI || "postgres://admin:admin@postgres:5432/smarttravel";

const pool = new Pool({
  connectionString: PG_URI,
});

pool.on("error", (err) => {
  console.error("❌ Postgres error:", err);
});

export default pool;
