import crypto from "crypto";
import redis from "../utils/redisClient.js";
import getMongo from "../utils/mongoClient.js";
import pool from "../utils/pgClient.js";
import { mlGetRecommended } from "../clients/mlClient.js";

function buildCtxHash({ city, travel_date }) {
  const raw = JSON.stringify({ city, travel_date });
  return crypto.createHash("md5").update(raw).digest("hex").slice(0, 8);
}

export async function getRecommendedFeed({ user_id, city, travel_date }) {
  const algo = "deepfm";
  const ctx_hash = buildCtxHash({ city, travel_date });

  const cacheKey = `rcache:rec:${user_id}:${city}:${travel_date}:${algo}:${ctx_hash}`;

  // 1. Redis
  const cached = await redis.get(cacheKey);
  if (cached) return { source: "cache", ...JSON.parse(cached) };

  // 2. Call ML
  const mlResponse = await mlGetRecommended({ user_id, city, travel_date });

  if (!mlResponse.recommendations?.length)
    throw new Error("ML service returned no recommendations");

  // 3. Insert into Postgres
  const client = await pool.connect();
  let recId;

  try {
    await client.query("BEGIN");

    const res = await client.query(
      `INSERT INTO recommendations
      (user_id, city_id, weather_id, generated_at, travel_date, algorithm)
      VALUES (
        $1,
        (SELECT city_id FROM cities WHERE LOWER(city_name)=LOWER($2) LIMIT 1),
        NULL,
        NOW(),
        $3,
        $4
      )
      RETURNING rec_id`,
      [user_id, city, travel_date, algo]
    );

    recId = res.rows[0].rec_id;

    for (const [i, item] of mlResponse.recommendations.entries()) {
      await client.query(
        `INSERT INTO recommendation_places
        (rec_id, place_id, rank, confidence_score)
        VALUES ($1, $2, $3, $4)`,
        [recId, item.place_id, i + 1, item.prediction]
      );
    }

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("❌ Postgres error:", err);
  } finally {
    client.release();
  }

  // 4. Insert into Mongo
  try {
    const mongo = await getMongo();
    const logs = mongo.collection("recommendation_logs");

    await logs.insertOne({
      rec_id: recId,
      ts: new Date(),
      user_id,
      city,
      travel_date,
      algo: { name: algo, version: "v1" },
      context: mlResponse.context,
      items: mlResponse.recommendations,
    });
  } catch (err) {
    console.error("❌ Mongo insert error:", err);
  }

  // 5. Cache
  const payload = {
    rec_id: recId,
    timestamp: mlResponse.timestamp,
    user: user_id,
    city,
    context: mlResponse.context,
    recommendations: mlResponse.recommendations,
  };

  await redis.setex(cacheKey, 1800, JSON.stringify(payload));

  return { source: "ml", ...payload };
}
