/**
 * Integration test i12 - personalized recommendations feed.
 *
 * Boilerplate only. Fill in assertions once expected behavior is finalized.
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

const TEST_CITY_ID = "test_city_001";
const TEST_CITY_NAME = "Test City";
const TEST_CAFE_ID = "test_place_cafe_001";
const TEST_PARK_ID = "test_place_park_001";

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

async function seedCityAndPlaces({ city = TEST_CITY_NAME, country = "TT" } = {}) {
  await pg.query(
    `INSERT INTO cities (city_id, city_name, country)
     VALUES ($1, $2, $3)
     ON CONFLICT (city_id) DO NOTHING`,
    [TEST_CITY_ID, city, country]
  );

  await pg.query(
    `INSERT INTO places_of_interest (place_id, city_id, place_name, category, popularity_score)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (place_id) DO NOTHING`,
    [TEST_CAFE_ID, TEST_CITY_ID, "Chill Cafe", "cafe", 0.9]
  );
  await pg.query(
    `INSERT INTO places_of_interest (place_id, city_id, place_name, category, popularity_score)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (place_id) DO NOTHING`,
    [TEST_PARK_ID, TEST_CITY_ID, "Sunny Park", "park", 0.8]
  );

  await pg.query(
    `INSERT INTO poi_tags (place_id, tag_name)
     VALUES ($1, $2)
     ON CONFLICT (place_id, tag_name) DO NOTHING`,
    [TEST_CAFE_ID, "cafe"]
  );
  await pg.query(
    `INSERT INTO poi_tags (place_id, tag_name)
     VALUES ($1, $2)
     ON CONFLICT (place_id, tag_name) DO NOTHING`,
    [TEST_PARK_ID, "park"]
  );

  return {
    city,
    city_id: TEST_CITY_ID,
    places: [
      { id: TEST_CAFE_ID, name: "Chill Cafe", category: "cafe", popularity_score: 0.9 },
      { id: TEST_PARK_ID, name: "Sunny Park", category: "park", popularity_score: 0.8 },
    ],
  };
}

function buildThompsonOverrides(preferredTag, otherTag) {
  return {
    wants_beta_alpha: { [preferredTag]: 1000, [otherTag]: 1 },
    wants_beta_beta: { [preferredTag]: 1, [otherTag]: 1000 },
  };
}

async function seedUserFeatureStore({ user_id, wants = ["cafe"], weights = ["1.0"], thompson = null } = {}) {
  await mongoDb.collection("feature_store").insertOne({
    type: "user_features",
    user_id: String(user_id),
    plan_id: null,
    learned_general_wants: wants.join("|"),
    learned_general_weights: weights.join("|"),
    ...(thompson || {}),
    updated_at: new Date(),
  });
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
});

afterAll(async () => {
  if (pg) await pg.end();
  if (mongoClient) await mongoClient.close();
});

/**
 * i12 - Generate personalized recommendations.
 *
 * Expected: user gets a personalized feed (likely via ML or fallback),
 * with recommendations relevant to stated preferences.
 */
describe("i12 - Generate personalized recommendations", () => {
  it("returns different top recommendations for different preferences", async () => {
    const cafeUser = await seedUser();
    const parkUser = await seedUser();
    const cafeToken = signToken(cafeUser.user_id);
    const parkToken = signToken(parkUser.user_id);

    await seedUserFeatureStore({
      user_id: cafeUser.user_id,
      wants: ["cafe"],
      weights: ["1.0"],
      thompson: buildThompsonOverrides("cafe", "park"),
    });
    await seedUserFeatureStore({
      user_id: parkUser.user_id,
      wants: ["park"],
      weights: ["1.0"],
      thompson: buildThompsonOverrides("park", "cafe"),
    });
    const { city } = await seedCityAndPlaces({ city: TEST_CITY_NAME });

    const cafeRes = await request(app)
      .get("/api/feed/recommended")
      .set("Authorization", `Bearer ${cafeToken}`)
      .query({ city });

    const parkRes = await request(app)
      .get("/api/feed/recommended")
      .set("Authorization", `Bearer ${parkToken}`)
      .query({ city });

    expect(cafeRes.status).toBe(200);
    expect(parkRes.status).toBe(200);
    expect(Array.isArray(cafeRes.body.recommendations)).toBe(true);
    expect(Array.isArray(parkRes.body.recommendations)).toBe(true);
    expect(cafeRes.body.recommendations.length).toBeGreaterThan(0);
    expect(parkRes.body.recommendations.length).toBeGreaterThan(0);

    expect(cafeRes.body.recommendations[0]?.id).toBe(TEST_CAFE_ID);
    expect(parkRes.body.recommendations[0]?.id).toBe(TEST_PARK_ID);
  });
});
