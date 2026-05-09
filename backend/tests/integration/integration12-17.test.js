/**
 * Integration tests i12–i17: personalised recommendations and interaction recording.
 *
 * i12  – Different preferences produce different recommendation rankings.
 * i13  – card_click events recorded; feature_store update drives updated ranking.
 * i14  – card_impression events (no click) recorded; de-prioritised tag stays off top.
 * i14b – Long card_dwell (≥20 s) persisted with exact dwell_ms.
 * i15  – POST /api/tripbag/smart_recommend: validation + ML proxy.
 * i16  – itinerary_add event persisted (hard-intent, triggers aggregation silently).
 * i17  – feedback_submitted event persisted with rating and rating_type.
 *
 * NOTE on aggregation: feature aggregation runs inside the ML service (fire-and-forget).
 * Backend integration tests cannot drive that step, so i13/i14 verify (a) events are
 * stored correctly, then (b) given a manually seeded feature_store (simulating the
 * result of aggregation), the recommendation endpoint returns the expected ranking.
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
  await mongoDb.collection("user_events").deleteMany({});
});

afterAll(async () => {
  if (pg) await pg.end();
  if (mongoClient) await mongoClient.close();
});

/**
 * i12 – Generate personalized recommendations.
 *
 * Different feature_store preferences (cafe vs park) produce different
 * top-ranked recommendations for the same city.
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

/**
 * i13 – Update recommendations after user clicks on places.
 *
 * Part A: card_click events are persisted to user_events with the correct entity.
 * Part B: Once the feature_store reflects those clicks (simulating aggregation),
 *         the recommendation endpoint ranks the clicked category first.
 */
describe("i13 - Update recommendations after user clicks on places", () => {
  it("records card_click and recommendations reflect the clicked preference", async () => {
    const user = await seedUser();
    const token = signToken(user.user_id);
    const { city } = await seedCityAndPlaces();
    const session_id = `sess_${Date.now()}`;

    // Part A – record the click
    const clickRes = await request(app)
      .put("/api/interactions/event")
      .set("Authorization", `Bearer ${token}`)
      .send({
        user_id: user.user_id,
        session_id,
        event: "card_click",
        page: "explore",
        entity: {
          type: "destination",
          id: TEST_CAFE_ID,
          name: "Chill Cafe",
          category: "cafe",
          poi_tags: "cafe",
          poi_popularity: 0.9,
          poi_city: city,
        },
        ui: { surface: "explore", rank: 0 },
      });

    expect(clickRes.status).toBe(200);

    const stored = await mongoDb.collection("user_events").findOne({
      user_id: String(user.user_id),
      event: "card_click",
    });
    expect(stored).not.toBeNull();
    expect(stored.entity.id).toBe(TEST_CAFE_ID);
    expect(stored.ts).toBeInstanceOf(Date);

    // Part B – seed feature_store reflecting what aggregation would produce,
    // then verify the recommendation endpoint ranks the cafe first.
    await seedUserFeatureStore({
      user_id: user.user_id,
      wants: ["cafe"],
      weights: ["1.0"],
      thompson: buildThompsonOverrides("cafe", "park"),
    });

    const recRes = await request(app)
      .get("/api/feed/recommended")
      .set("Authorization", `Bearer ${token}`)
      .query({ city });

    expect(recRes.status).toBe(200);
    expect(recRes.body.recommendations.length).toBeGreaterThan(0);
    expect(recRes.body.recommendations[0]?.id).toBe(TEST_CAFE_ID);
  });
});

/**
 * i14 – Update recommendations after user ignores places.
 *
 * Part A: Multiple card_impression events (no card_click) are persisted to user_events.
 * Part B: Once the feature_store de-prioritises the ignored tag, the ignored place
 *         does not appear at the top of the recommendation list.
 */
describe("i14 - Update recommendations after user ignores places", () => {
  it("records impressions-without-clicks and ignored place is not ranked first", async () => {
    const user = await seedUser();
    const token = signToken(user.user_id);
    const { city } = await seedCityAndPlaces();
    const session_id = `sess_${Date.now()}`;

    // Part A – record three impressions of the park with no click
    for (let i = 0; i < 3; i++) {
      const res = await request(app)
        .put("/api/interactions/event")
        .set("Authorization", `Bearer ${token}`)
        .send({
          user_id: user.user_id,
          session_id,
          event: "card_impression",
          page: "explore",
          entity: {
            type: "destination",
            id: TEST_PARK_ID,
            name: "Sunny Park",
            category: "park",
            poi_tags: "park",
            poi_popularity: 0.8,
            poi_city: city,
          },
        });
      expect(res.status).toBe(200);
    }

    const impressions = await mongoDb
      .collection("user_events")
      .find({ user_id: String(user.user_id), event: "card_impression" })
      .toArray();
    expect(impressions).toHaveLength(3);
    expect(impressions[0].entity.id).toBe(TEST_PARK_ID);

    // Part B – seed feature_store preferring cafe (park effectively de-prioritised)
    await seedUserFeatureStore({
      user_id: user.user_id,
      wants: ["cafe"],
      weights: ["1.0"],
      thompson: buildThompsonOverrides("cafe", "park"),
    });

    const recRes = await request(app)
      .get("/api/feed/recommended")
      .set("Authorization", `Bearer ${token}`)
      .query({ city });

    expect(recRes.status).toBe(200);
    expect(recRes.body.recommendations.length).toBeGreaterThan(0);
    expect(recRes.body.recommendations[0]?.id).not.toBe(TEST_PARK_ID);
  });
});

/**
 * i14b – Update recommendations after long dwell time.
 *
 * A card_dwell event with dwell_ms ≥ 20 000 is persisted verbatim so that
 * the subsequent aggregation pass can use the signal.
 */
describe("i14b - Long dwell time recorded for recommendation update", () => {
  it("persists card_dwell event with dwell_ms >= 20000 to user_events", async () => {
    const user = await seedUser();
    const token = signToken(user.user_id);
    const { city } = await seedCityAndPlaces();
    const session_id = `sess_${Date.now()}`;
    const DWELL_MS = 22000;

    const res = await request(app)
      .put("/api/interactions/event")
      .set("Authorization", `Bearer ${token}`)
      .send({
        user_id: user.user_id,
        session_id,
        event: "card_dwell",
        page: "explore",
        entity: {
          type: "destination",
          id: TEST_CAFE_ID,
          name: "Chill Cafe",
          category: "cafe",
          poi_tags: "cafe",
          poi_popularity: 0.9,
          poi_city: city,
        },
        metrics: { dwell_ms: DWELL_MS, followed_by_click: false },
      });

    expect(res.status).toBe(200);

    const doc = await mongoDb.collection("user_events").findOne({
      user_id: String(user.user_id),
      event: "card_dwell",
    });
    expect(doc).not.toBeNull();
    expect(Number(doc.metrics.dwell_ms)).toBe(DWELL_MS);
    expect(doc.metrics.followed_by_click).toBe(false);
  });
});

/**
 * i15 – Handle trip itinerary: POST /api/tripbag/smart_recommend.
 *
 * Validates input (saved_places required, non-empty) and proxies to the ML service.
 * The ML service may or may not be reachable in the test environment; the backend
 * must not return a 500 for network-level unavailability.
 */
describe("i15 - Handle trip itinerary generation (smart_recommend)", () => {
  it("returns 400 when saved_places is missing", async () => {
    const user = await seedUser();
    const token = signToken(user.user_id);

    const res = await request(app)
      .post("/api/tripbag/smart_recommend")
      .set("Authorization", `Bearer ${token}`)
      .send({ travel_date: "2026-06-01" });

    expect(res.status).toBe(400);
    expect(res.body.error).toBeDefined();
  });

  it("returns 400 when saved_places is an empty array", async () => {
    const user = await seedUser();
    const token = signToken(user.user_id);

    const res = await request(app)
      .post("/api/tripbag/smart_recommend")
      .set("Authorization", `Bearer ${token}`)
      .send({ saved_places: [], travel_date: "2026-06-01" });

    expect(res.status).toBe(400);
  });

  it("proxies valid request to ML service and does not crash (200 or service-unavailable)", async () => {
    const user = await seedUser();
    const token = signToken(user.user_id);
    await seedCityAndPlaces();

    const res = await request(app)
      .post("/api/tripbag/smart_recommend")
      .set("Authorization", `Bearer ${token}`)
      .send({
        saved_places: [TEST_CAFE_ID],
        travel_date: "2026-06-01",
      });

    // Backend must not crash. If the ML service is up → 200.
    // If it is unreachable or rate-limited → 503/504/429.
    expect([200, 429, 503, 504]).toContain(res.status);
    if (res.status === 200) {
      expect(res.body).toBeDefined();
    }
  });
});

/**
 * i16 – Handle trip itinerary: user saves chosen itinerary to the database.
 *
 * Records an itinerary_add event (a hard-intent event that triggers feature
 * aggregation fire-and-forget) and verifies the event is persisted with the
 * correct entity and day_index.
 */
describe("i16 - User saves chosen itinerary (itinerary_add event)", () => {
  it("persists itinerary_add event with entity and day_index to user_events", async () => {
    const user = await seedUser();
    const token = signToken(user.user_id);
    const { city } = await seedCityAndPlaces();
    const session_id = `sess_${Date.now()}`;

    const res = await request(app)
      .put("/api/interactions/event")
      .set("Authorization", `Bearer ${token}`)
      .send({
        user_id: user.user_id,
        session_id,
        event: "itinerary_add",
        page: "roadmap",
        entity: {
          type: "destination",
          id: TEST_CAFE_ID,
          name: "Chill Cafe",
          category: "cafe",
          poi_tags: "cafe",
          poi_popularity: 0.9,
          poi_city: city,
        },
        metrics: { day_index: 0 },
      });

    expect(res.status).toBe(200);

    const doc = await mongoDb.collection("user_events").findOne({
      user_id: String(user.user_id),
      event: "itinerary_add",
    });
    expect(doc).not.toBeNull();
    expect(doc.entity.id).toBe(TEST_CAFE_ID);
    expect(doc.metrics.day_index).toBe(0);
    expect(doc.page).toBe("roadmap");
  });
});

/**
 * i17 – Learns user behaviour: user rating reflected in the system.
 *
 * Records a feedback_submitted event (a hard-intent event) with a numeric rating
 * and rating_type. The aggregation pass uses this signal to adjust future
 * recommendation scores.
 */
describe("i17 - User rating persisted for recommendation learning", () => {
  it("persists feedback_submitted event with rating and rating_type to user_events", async () => {
    const user = await seedUser();
    const token = signToken(user.user_id);
    const { city } = await seedCityAndPlaces();
    const session_id = `sess_${Date.now()}`;

    const res = await request(app)
      .put("/api/interactions/event")
      .set("Authorization", `Bearer ${token}`)
      .send({
        user_id: user.user_id,
        session_id,
        event: "feedback_submitted",
        page: "visit",
        entity: {
          type: "destination",
          id: TEST_CAFE_ID,
          name: "Chill Cafe",
          category: "cafe",
          poi_tags: "cafe",
          poi_popularity: 0.9,
          poi_city: city,
        },
        metrics: {
          rating: 4,
          rating_type: "post_visit",
        },
      });

    expect(res.status).toBe(200);

    const doc = await mongoDb.collection("user_events").findOne({
      user_id: String(user.user_id),
      event: "feedback_submitted",
    });
    expect(doc).not.toBeNull();
    expect(doc.metrics.rating).toBe(4);
    expect(doc.metrics.rating_type).toBe("post_visit");
    expect(doc.entity.id).toBe(TEST_CAFE_ID);
  });
});
