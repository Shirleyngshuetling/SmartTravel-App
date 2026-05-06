/**
 * Integration tests i4-i11 (settings & preferences flows).
 *
 * Use real Express app via supertest, real Postgres +
 * MongoDB. No service or client mocks. Each test seeds its own user and
 * asserts both the HTTP response and persisted DB state.
 *
 * Requires PG_URI and MONGO_URI env vars and live Postgres + Mongo.
 * Run inside the backend test Docker harness.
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

async function seedPlace() {
  const cityRes = await pg.query(
    `INSERT INTO cities (city_name, country) VALUES ('Testville', 'TT') RETURNING city_id`
  );
  const placeRes = await pg.query(
    `INSERT INTO places_of_interest (place_id, city_id, place_name, category)
     VALUES ($1, $2, 'Test Cafe', 'cafe')
     RETURNING place_id`,
    [`place_${Date.now()}`, cityRes.rows[0].city_id]
  );
  return placeRes.rows[0].place_id;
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
    `TRUNCATE TABLE users, cities, places_of_interest, tripbag_items
     RESTART IDENTITY CASCADE`
  );
  await mongoDb.collection("feature_store").deleteMany({});
  await mongoDb.collection("user_events").deleteMany({});
});

afterAll(async () => {
  if (pg) await pg.end();
  if (mongoClient) await mongoClient.close();
});

/**
 * i4 - Update travel preference.
 * POST /api/user/onboarding -> 200 + Mongo feature_store updated.
 */
describe("i4 - Update travel preference", () => {
  it("persists preferred_categories to feature_store as pipe-separated wants", async () => {
    const user = await seedUser();
    const token = signToken(user.user_id);

    const res = await request(app)
      .post("/api/user/onboarding")
      .set("Authorization", `Bearer ${token}`)
      .send({ preferred_categories: ["cafes", "parks"] });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      message: "Onboarding preferences submitted successfully",
    });

    const doc = await mongoDb
      .collection("feature_store")
      .findOne({ type: "user_features", user_id: user.user_id });
    expect(doc).toBeTruthy();
    expect(doc.learned_general_wants).toBe("cafes|parks");
    expect(doc.learned_general_weights).toBe("1.0|1.0");
  });

  it("rejects non-array preferred_categories with 400", async () => {
    const user = await seedUser();
    const token = signToken(user.user_id);

    const res = await request(app)
      .post("/api/user/onboarding")
      .set("Authorization", `Bearer ${token}`)
      .send({ preferred_categories: "cafes" });

    expect(res.status).toBe(400);
  });
});

/**
 * i5 - Add new travel preference.
 * POST /api/user/onboarding with single category -> 200 + Mongo updated.
 */
describe("i5 - Add new travel preference", () => {
  it("stores cafes preference in feature_store", async () => {
    const user = await seedUser();
    const token = signToken(user.user_id);

    await request(app)
      .post("/api/user/onboarding")
      .set("Authorization", `Bearer ${token}`)
      .send({ preferred_categories: ["cafes"] })
      .expect(200);

    const doc = await mongoDb
      .collection("feature_store")
      .findOne({ type: "user_features", user_id: user.user_id });
    expect(doc).toBeTruthy();
    expect(doc.learned_general_wants).toBe("cafes");
    expect(doc.learned_general_weights).toBe("1.0");
  });
});

/**
 * i6 - Modify budget. Schema column is `price_sensitivity` (1-5).
 * PATCH /api/user/profile -> 200 + users.price_sensitivity updated in Postgres.
 */
describe("i6 - Modify budget (price_sensitivity)", () => {
  it("PATCH /api/user/profile updates price_sensitivity", async () => {
    const user = await seedUser();
    const token = signToken(user.user_id);

    const res = await request(app)
      .patch("/api/user/profile")
      .set("Authorization", `Bearer ${token}`)
      .send({ price_sensitivity: 4 });

    expect(res.status).toBe(200);

    const { rows } = await pg.query(
      `SELECT price_sensitivity FROM users WHERE user_id = $1`,
      [user.user_id]
    );
    expect(rows[0].price_sensitivity).toBe(4);
  });
});

/**
 * i7 - Change preferred language 
 * PATCH /api/user/profile -> 200 + users.preferred_language updated.
 */
describe("i7 - Change preferred language", () => {
  it("PATCH /api/user/profile updates preferred_language to 'fr'", async () => {
    const user = await seedUser();
    const token = signToken(user.user_id);

    const res = await request(app)
      .patch("/api/user/profile")
      .set("Authorization", `Bearer ${token}`)
      .send({ preferred_language: "fr" });

    expect(res.status).toBe(200);
    expect(res.body.preferred_language).toBe("fr");

    const { rows } = await pg.query(
      `SELECT preferred_language FROM users WHERE user_id = $1`,
      [user.user_id]
    );
    expect(rows[0].preferred_language).toBe("fr");
  });
});

/**
 * i8 - Change currency.
 * PATCH /api/user/profile -> 200 + users.preferred_currency = 'USD'.
 */
describe("i8 - Change currency", () => {
  it("PATCH /api/user/profile updates preferred_currency to USD", async () => {
    const user = await seedUser();
    const token = signToken(user.user_id);

    const res = await request(app)
      .patch("/api/user/profile")
      .set("Authorization", `Bearer ${token}`)
      .send({ preferred_currency: "USD" });

    expect(res.status).toBe(200);
    expect(res.body.preferred_currency).toBe("USD");

    const { rows } = await pg.query(
      `SELECT preferred_currency FROM users WHERE user_id = $1`,
      [user.user_id]
    );
    expect(rows[0].preferred_currency).toBe("USD");
  });
});

/**
 * i9 - Like a place.
 * POST /api/interactions/wishlist -> tripbag_items row inserted.
 */
describe("i9 - Like a place (wishlist save)", () => {
  it("POST /api/interactions/wishlist persists tripbag_items row", async () => {
    const user = await seedUser();
    const token = signToken(user.user_id);
    const place_id = await seedPlace();

    const res = await request(app)
      .post("/api/interactions/wishlist")
      .set("Authorization", `Bearer ${token}`)
      .send({ place_id });

    expect(res.status).toBeLessThan(300);

    const { rows } = await pg.query(
      `SELECT user_id, place_id FROM tripbag_items WHERE user_id = $1`,
      [user.user_id]
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].place_id).toBe(place_id);
  });
});

/**
 * i10 - Change distance units.
 * PATCH /api/user/profile -> 200 + users.preferred_distance_unit = 'km'.
 */
describe("i10 - Change distance units", () => {
  it("PATCH /api/user/profile updates preferred_distance_unit to km", async () => {
    const user = await seedUser();
    const token = signToken(user.user_id);

    const res = await request(app)
      .patch("/api/user/profile")
      .set("Authorization", `Bearer ${token}`)
      .send({ preferred_distance_unit: "km" });

    expect(res.status).toBe(200);
    expect(res.body.preferred_distance_unit).toBe("km");

    const { rows } = await pg.query(
      `SELECT preferred_distance_unit FROM users WHERE user_id = $1`,
      [user.user_id]
    );
    expect(rows[0].preferred_distance_unit).toBe("km");
  });
});

/**
 * i11 - Change temperature units.
 * PATCH /api/user/profile -> 200 + users.preferred_temperature_unit = 'fahrenheit'.
 */
describe("i11 - Change temperature units", () => {
  it("PATCH /api/user/profile updates preferred_temperature_unit to 'F'", async () => {
    const user = await seedUser();
    const token = signToken(user.user_id);

    const res = await request(app)
      .patch("/api/user/profile")
      .set("Authorization", `Bearer ${token}`)
      .send({ preferred_temperature_unit: "F" });

    expect(res.status).toBe(200);
    expect(res.body.preferred_temperature_unit).toBe("F");

    const { rows } = await pg.query(
      `SELECT preferred_temperature_unit FROM users WHERE user_id = $1`,
      [user.user_id]
    );
    expect(rows[0].preferred_temperature_unit).toBe("F");
  });
});

/**
 * i18 - Click-stream tracking.
 * PUT /api/interactions/event with event="card_click" -> 200 + Mongo
 * `user_events` document persisted with the click metadata.
 */
describe("i18 - Click stream tracking", () => {
  it("PUT /api/interactions/event records a card_click in user_events", async () => {
    const user = await seedUser();
    const token = signToken(user.user_id);
    const session_id = `sess_${Date.now()}`;

    const res = await request(app)
      .put("/api/interactions/event")
      .set("Authorization", `Bearer ${token}`)
      .send({
        user_id: user.user_id,
        session_id,
        event: "card_click",
        page: "explore",
        entity: { type: "destination", id: "place_x", name: "Cafe X", category: "cafe" },
        ui: { surface: "explore", rank: 0 },
      });

    expect(res.status).toBe(200);

    const doc = await mongoDb
      .collection("user_events")
      .findOne({ user_id: user.user_id, event: "card_click" });
    expect(doc).toBeTruthy();
    expect(doc.session_id).toBe(session_id);
    expect(doc.page).toBe("explore");
    expect(doc.entity.id).toBe("place_x");
    expect(doc.ts).toBeInstanceOf(Date);
  });
});

/**
 * i19 - Dwell-time tracking.
 * PUT /api/interactions/event with event="card_dwell" and metrics.dwell_ms
 * -> 200 + Mongo `user_events` document persisted with the dwell duration.
 */
describe("i19 - Dwell time tracking", () => {
  it("PUT /api/interactions/event records card_dwell with dwell_ms", async () => {
    const user = await seedUser();
    const token = signToken(user.user_id);
    const session_id = `sess_${Date.now()}`;
    const dwellMs = 22000;

    const res = await request(app)
      .put("/api/interactions/event")
      .set("Authorization", `Bearer ${token}`)
      .send({
        user_id: user.user_id,
        session_id,
        event: "card_dwell",
        page: "explore",
        entity: { type: "destination", id: "place_y", name: "Park Y", category: "park" },
        metrics: { dwell_ms: dwellMs, followed_by_click: false },
      });

    expect(res.status).toBe(200);

    const doc = await mongoDb
      .collection("user_events")
      .findOne({ user_id: user.user_id, event: "card_dwell" });
    expect(doc).toBeTruthy();
    expect(Number(doc.metrics.dwell_ms)).toBe(dwellMs);
    expect(doc.metrics.followed_by_click).toBe(false);
  });
});

/**
 * i20 - Abandonment pattern. Inferred from a session that has
 * card_impression events but no card_click and no tripbag_add.
 *
 * Sends two impressions for an "abandoned" session, then asserts the
 * aggregation: impressions > 0, clicks = 0, tripbag_add = 0.
 */
describe("i20 - Abandonment pattern (impression without click or wishlist add)", () => {
  it("identifies a session with impressions but no engagement", async () => {
    const user = await seedUser();
    const token = signToken(user.user_id);
    const session_id = `abandoned_${Date.now()}`;

    // two card_impression events, no follow-up click or tripbag_add
    for (const place of ["place_a", "place_b"]) {
      await request(app)
        .put("/api/interactions/event")
        .set("Authorization", `Bearer ${token}`)
        .send({
          user_id: user.user_id,
          session_id,
          event: "card_impression",
          page: "explore",
          entity: { type: "destination", id: place, name: place, category: "cafe" },
        })
        .expect(200);
    }

    const counts = await mongoDb
      .collection("user_events")
      .aggregate([
        { $match: { user_id: user.user_id, session_id } },
        { $group: { _id: "$event", count: { $sum: 1 } } },
      ])
      .toArray();

    const byEvent = Object.fromEntries(counts.map((r) => [r._id, r.count]));
    expect(byEvent.card_impression).toBe(2);
    expect(byEvent.card_click || 0).toBe(0);
    expect(byEvent.tripbag_add || 0).toBe(0);
  });
});

/**
 * i21 - Dislike a recommendation (wishlist removal — closest existing flow).
 *
 * Adds a place to the wishlist, then removes it via DELETE
 * /api/interactions/wishlist; asserts the tripbag_items row is gone.
 */
describe("i21 - Wishlist removal (dislike-equivalent)", () => {
  it("DELETE /api/interactions/wishlist removes the tripbag_items row", async () => {
    const user = await seedUser();
    const token = signToken(user.user_id);
    const place_id = await seedPlace();

    await request(app)
      .post("/api/interactions/wishlist")
      .set("Authorization", `Bearer ${token}`)
      .send({ place_id })
      .expect(200);

    const before = await pg.query(
      `SELECT 1 FROM tripbag_items WHERE user_id = $1 AND place_id = $2`,
      [user.user_id, place_id]
    );
    expect(before.rows).toHaveLength(1);

    const res = await request(app)
      .delete("/api/interactions/wishlist")
      .set("Authorization", `Bearer ${token}`)
      .send({ place_id });
    expect(res.status).toBe(200);

    const after = await pg.query(
      `SELECT 1 FROM tripbag_items WHERE user_id = $1 AND place_id = $2`,
      [user.user_id, place_id]
    );
    expect(after.rows).toHaveLength(0);
  });
});
