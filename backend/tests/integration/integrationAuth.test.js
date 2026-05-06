/**
 * Integration tests i1-i3, i24-i26 (auth flows: login + register).
 *
 * Migrated to use real Express via supertest, real Postgres.
 * No service or pgClient mocks.
 */
process.env.NODE_ENV = "test";

import { describe, it, expect, beforeAll, afterEach, afterAll } from "@jest/globals";
import request from "supertest";
import bcrypt from "bcrypt";
import { Client } from "pg";

import app from "../../src/index.js";

let pg;

async function seedUser({ username, password = "pw", full_name = "Test User", email, age = 25 } = {}) {
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const u = username || `u_${suffix}`;
  const e = email || `${u}@test.com`;
  const passwordHash = await bcrypt.hash(password, 4);
  const { rows } = await pg.query(
    `INSERT INTO users (username, full_name, password_hash, email, age, is_active)
     VALUES ($1, $2, $3, $4, $5, TRUE)
     RETURNING user_id, username, email`,
    [u, full_name, passwordHash, e, age]
  );
  return { ...rows[0], plainPassword: password };
}

beforeAll(async () => {
  pg = new Client({ connectionString: process.env.PG_URI });
  await pg.connect();
}, 30000);

afterEach(async () => {
  await pg.query(`TRUNCATE TABLE users RESTART IDENTITY CASCADE`);
});

afterAll(async () => {
  if (pg) await pg.end();
});

/**
 * i1 - Login Correct User.
 * POST /api/auth/login -> 200 + { message: "Login successful", token, user }.
 */
describe("i1 - Login correct user", () => {
  it("returns 200 and a JWT for valid credentials", async () => {
    const user = await seedUser();

    const res = await request(app)
      .post("/api/auth/login")
      .send({ username: user.username, password: user.plainPassword });

    expect(res.status).toBe(200);
    expect(res.body.message).toBe("Login successful");
    expect(typeof res.body.token).toBe("string");
    expect(res.body.token.length).toBeGreaterThan(0);
    expect(res.body.user).toMatchObject({ username: user.username });
  });
});

/**
 * i2 - Login with wrong password.
 * POST /api/auth/login -> 401 + "Incorrect username or password.".
 */
describe("i2 - Login with wrong password", () => {
  it("returns 401 when password is incorrect", async () => {
    const user = await seedUser();

    const res = await request(app)
      .post("/api/auth/login")
      .send({ username: user.username, password: "wrong-password" });

    expect(res.status).toBe(401);
    expect(res.body.message).toBe("Incorrect username or password.");
  });
});

/**
 * i3 - Login with wrong username.
 * POST /api/auth/login -> 401 + "Incorrect username or password.".
 */
describe("i3 - Login with wrong username", () => {
  it("returns 401 when username does not exist", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ username: "nonexistent_user", password: "anything" });

    expect(res.status).toBe(401);
    expect(res.body.message).toBe("Incorrect username or password.");
  });
});

/**
 * i24 - Register new user with valid details.
 * POST /api/auth/register -> 201 + user persisted in Postgres.
 */
describe("i24 - Register new user (valid details)", () => {
  it("creates a new user, returns 201, persists row in users table", async () => {
    const username = `new_${Date.now()}`;
    const email = `${username}@test.com`;

    const res = await request(app)
      .post("/api/auth/register")
      .send({
        username,
        password: "pw",
        full_name: "Test User",
        email,
        age: 25,
        budget_limit: 3,
      });

    expect(res.status).toBe(201);
    expect(res.body.message).toBe("User registered successfully!");
    expect(res.body.user).toMatchObject({ username });

    const { rows } = await pg.query(
      `SELECT username, email, age, price_sensitivity FROM users WHERE username = $1`,
      [username]
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].email).toBe(email.toLowerCase());
    expect(rows[0].age).toBe(25);
    expect(rows[0].price_sensitivity).toBe(3);
  });
});

/**
 * i25 - Register with duplicate username.
 * POST /api/auth/register -> 409 because UNIQUE constraint on users.username fires.
 */
describe("i25 - Register with duplicate username", () => {
  it("returns 409 when username already exists", async () => {
    const existing = await seedUser({ username: "dup_user" });

    const res = await request(app)
      .post("/api/auth/register")
      .send({
        username: existing.username,
        password: "pw",
        full_name: "Test User",
        email: "different@test.com",
        age: 25,
        budget_limit: 3,
      });

    expect(res.status).toBe(409);
    expect(res.body.message).toBe("Username already exists, try another!");
  });
});

/**
 * i26 - Register with missing username/password fields.
 * POST /api/auth/register -> 400 short-circuited before DB.
 */
describe("i26 - Register with missing fields", () => {
  it("returns 400 when username and password are blank", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ username: "", password: "" });

    expect(res.status).toBe(400);
    expect(res.body.message).toBe("Username and password required");
  });
});
