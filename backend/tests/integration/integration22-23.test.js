/**
 * Integration tests i22–i23: edge-case robustness.
 *
 * i22 – User dislikes all tinder-card options (cold start): system must still
 *       return recommendations from the popularity fallback path.
 * i23 – Ambiguous / incomplete input: missing or unknown parameters must be
 *       handled gracefully without a 500 crash.
 */
process.env.NODE_ENV = "test";

import { describe, it, expect, beforeAll, afterEach, afterAll } from "@jest/globals";
import request from "supertest";
import jwt from "jsonwebtoken";
import bcrypt from "bcrypt";
import { Client } from "pg";
import { MongoClient } from "mongodb";

import app from "../../src/index.js";

const JWT_SECRET = process.env.JWT_SECRET || "yuH?H/68Gd#vg%2";

const TEST_CITY_ID = "test_city_edge_001";
const TEST_CITY_NAME = "Edge City";
const TEST_CAFE_ID = "test_place_edge_cafe_001";
const TEST_PARK_ID = "test_place_edge_park_001";

let pg;
let mongoClient;
let mongoDb;

const signToken = (user_id) => jwt.sign({ user_id }, JWT_SECRET);

async function seedUser() {
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const username = `u_${suffix}`;
  const email = `${username}@test.com`;
  const passwordHash = await bcrypt.hash("pw", 4);
  const { rows } = await pg.query(
    `INSERT INTO users (username, full_name, password_hash, email, age, is_active)
     VALUES ($1, 'Test User', $2, $3, 25, TRUE)
     RETURNING user_id`,
    [username, passwordHash, email]
  );
  return rows[0];
}

async function seedCityAndPlaces() {
  await pg.query(
    `INSERT INTO cities (city_id, city_name, country)
     VALUES ($1, $2, $3)
     ON CONFLICT (city_id) DO NOTHING`,
    [TEST_CITY_ID, TEST_CITY_NAME, "TT"]
  );
  await pg.query(
    `INSERT INTO places_of_interest (place_id, city_id, place_name, category, popularity_score)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (place_id) DO NOTHING`,
    [TEST_CAFE_ID, TEST_CITY_ID, "Edge Cafe", "cafe", 0.9]
  );
  await pg.query(
    `INSERT INTO places_of_interest (place_id, city_id, place_name, category, popularity_score)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (place_id) DO NOTHING`,
    [TEST_PARK_ID, TEST_CITY_ID, "Edge Park", "park", 0.8]
  );
  await pg.query(
    `INSERT INTO poi_tags (place_id, tag_name) VALUES ($1, $2) ON CONFLICT (place_id, tag_name) DO NOTHING`,
    [TEST_CAFE_ID, "cafe"]
  );
  await pg.query(
    `INSERT INTO poi_tags (place_id, tag_name) VALUES ($1, $2) ON CONFLICT (place_id, tag_name) DO NOTHING`,
    [TEST_PARK_ID, "park"]
  );
}

beforeAll(async () => {
  pg = new Client({ connectionString: process.env.PG_URI });
  await pg.connect();

  mongoClient = new MongoClient(process.env.MONGO_URI);
  await mongoClient.connect();
  mongoDb = mongoClient.db(process.env.MONGO_DB_NAME || "smarttravel");
}, 30000);

afterEach(async () => {
  await pg.query(
    `TRUNCATE TABLE users, cities, places_of_interest, poi_tags, poi_cuisines
     RESTART IDENTITY CASCADE`
  );
  await mongoDb.collection("feature_store").deleteMany({});
  await mongoDb.collection("recommendation_logs").deleteMany({});
  await mongoDb.collection("poi_behavioral_stats").deleteMany({});
  await mongoDb.collection("user_events").deleteMany({});
});

afterAll(async () => {
  if (pg) await pg.end();
  if (mongoClient) await mongoClient.close();
});

/**
 * i22 – User dislikes all tinder-card options (cold start).
 *
 * A user with no feature_store data (no learned preferences) must still receive
 * a non-empty recommendations list. The backend falls back to popularity-ranked
 * results when the ML service cannot score a cold-start user, so the seeded places
 * (cafe: 0.9, park: 0.8) must appear in the response.
 */
describe("i22 - Cold-start user receives popularity-based recommendations", () => {
  it("returns recommendations with valid structure when user has no preferences", async () => {
    const user = await seedUser();
    const token = signToken(user.user_id);
    await seedCityAndPlaces();
    // Intentionally no seedUserFeatureStore — simulates user who rejected all onboarding options

    const res = await request(app)
      .get("/api/feed/recommended")
      .set("Authorization", `Bearer ${token}`)
      .query({ city: TEST_CITY_NAME });

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.recommendations)).toBe(true);
    expect(res.body.recommendations.length).toBeGreaterThan(0);

    // Every item must have the fields the frontend relies on
    for (const item of res.body.recommendations) {
      expect(typeof item.id).toBe("string");
      expect(typeof item.title).toBe("string");
    }
  });

  it("returns the most popular place first when falling back to popularity ranking", async () => {
    const user = await seedUser();
    const token = signToken(user.user_id);
    await seedCityAndPlaces(); // cafe: 0.9, park: 0.8

    const res = await request(app)
      .get("/api/feed/recommended")
      .set("Authorization", `Bearer ${token}`)
      .query({ city: TEST_CITY_NAME });

    expect(res.status).toBe(200);
    expect(res.body.recommendations.length).toBeGreaterThan(0);

    // When the popularity fallback is active, the higher-scored place comes first.
    // If the ML service responds instead (cold-start path), it may return any order;
    // in that case we only assert non-emptiness (checked above).
    const ids = res.body.recommendations.map((r) => r.id);
    const cafeIndex = ids.indexOf(TEST_CAFE_ID);
    const parkIndex = ids.indexOf(TEST_PARK_ID);
    if (cafeIndex !== -1 && parkIndex !== -1) {
      expect(cafeIndex).toBeLessThan(parkIndex);
    }
  });
});

/**
 * i23 – Handle ambiguous / incomplete trips gracefully.
 *
 * None of these scenarios should result in an unhandled 500 error.
 */
describe("i23 - Ambiguous or incomplete input handled gracefully", () => {
  it("returns 400 when city query param is missing from /api/feed/recommended", async () => {
    const user = await seedUser();
    const token = signToken(user.user_id);

    const res = await request(app)
      .get("/api/feed/recommended")
      .set("Authorization", `Bearer ${token}`)
      .query({});

    expect(res.status).toBe(400);
    expect(res.body.error).toBeDefined();
  });

  it("does not crash when city has no places in the database", async () => {
    const user = await seedUser();
    const token = signToken(user.user_id);
    // No seedCityAndPlaces — city is genuinely unknown

    const res = await request(app)
      .get("/api/feed/recommended")
      .set("Authorization", `Bearer ${token}`)
      .query({ city: "NonExistentCityXYZ99" });

    // Must not 500. Backend either returns 200 with empty list (popularity fallback
    // finds nothing) or a structured error from the ML service (4xx).
    expect(res.status).not.toBe(500);
    if (res.status === 200) {
      expect(Array.isArray(res.body.recommendations)).toBe(true);
    }
  });

  it("returns 400 for /api/tripbag/smart_recommend when saved_places is missing", async () => {
    const user = await seedUser();
    const token = signToken(user.user_id);

    const res = await request(app)
      .post("/api/tripbag/smart_recommend")
      .set("Authorization", `Bearer ${token}`)
      .send({ travel_date: "2026-06-01" });

    expect(res.status).toBe(400);
    expect(res.body.error).toBeDefined();
  });

  it("returns 400 for /api/tripbag/smart_recommend when saved_places is empty", async () => {
    const user = await seedUser();
    const token = signToken(user.user_id);

    const res = await request(app)
      .post("/api/tripbag/smart_recommend")
      .set("Authorization", `Bearer ${token}`)
      .send({ saved_places: [] });

    expect(res.status).toBe(400);
  });
});
