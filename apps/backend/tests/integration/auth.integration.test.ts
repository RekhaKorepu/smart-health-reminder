process.env.DB_NAME = "smart_health_auth_test";

import * as assert from "node:assert/strict";
import { test, describe, before, after } from "node:test";
import { MongoClient, Db } from "mongodb";
import { Server } from "node:net";
import app from "../../src/api/server";
import { getDb } from "../../src/db/client";

const TEST_DB = "smart_health_auth_test";
const TEST_PORT = 3005;
const BASE_URL = `http://localhost:${TEST_PORT}`;
const uri = process.env.MONGO_URI;

if (!uri) {
  console.error("❌  MONGO_URI is not set. Check your .env file.");
  process.exit(1);
}

describe("Authentication & Session Middleware - Phase 6 Integration Tests", () => {
  let dbClient: MongoClient;
  let db: Db;
  let server: Server;
  const RUN_ID = Date.now().toString(36);
  const PHONE_NUMBER = `+15559990${String(Date.now()).slice(-4)}`;

  before(async () => {
    // Connect to database
    dbClient = new MongoClient(uri);
    await dbClient.connect();
    db = dbClient.db(TEST_DB);

    // Seed mock data or clean up
    await db.collection("users").deleteMany({});
    await db.collection("reminder_events").deleteMany({});

    // Spin up express server on a separate port for HTTP testing
    await new Promise<void>((resolve) => {
      server = app.listen(TEST_PORT, "0.0.0.0", () => {
        resolve();
      });
    });
  });

  after(async () => {
    // Close server and database connections
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
    await dbClient.close();
  });

  // ─── 1. Registration tests ─────────────────────────────────────────────────

  test("TC-AUTH-REG-01: Register user successfully with valid details", async () => {
    const response = await fetch(`${BASE_URL}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Test User",
        phoneNumber: PHONE_NUMBER,
        password: "supersecretpassword123",
        role: "DEPENDENT",
      }),
    });

    assert.equal(response.status, 201);
    const body = await response.json() as any;

    assert.equal(body.success, true);
    assert.ok(body.token);
    assert.equal(body.user.name, "Test User");
    assert.equal(body.user.phoneNumber, PHONE_NUMBER);
    assert.equal(body.user.role, "DEPENDENT");

    // Check database entry
    const user = await db.collection("users").findOne({ id: body.user.id });
    assert.ok(user);
    assert.equal(user.name, "Test User");
    assert.notEqual(user.password_hash, "supersecretpassword123"); // Password must be hashed
  });

  test("TC-AUTH-REG-02: Prevent registration with duplicate phone number", async () => {
    const response = await fetch(`${BASE_URL}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Duplicate User",
        phoneNumber: PHONE_NUMBER, // same phone number
        password: "supersecretpassword123",
        role: "CAREGIVER",
      }),
    });

    assert.equal(response.status, 409);
    const body = await response.json() as any;
    assert.equal(body.error, "CONFLICT");
  });

  test("TC-AUTH-REG-03: Reject registration with invalid input constraints", async () => {
    // Invalid password length (< 8 chars)
    const response = await fetch(`${BASE_URL}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "A",
        phoneNumber: PHONE_NUMBER,
        password: "short",
        role: "INVALID_ROLE",
      }),
    });

    assert.equal(response.status, 400);
    const body = await response.json() as any;
    assert.equal(body.error, "VALIDATION_ERROR");
    assert.ok(body.issues.length > 0);
  });

  // ─── 2. Login tests ────────────────────────────────────────────────────────

  test("TC-AUTH-LGN-01: Log in user successfully with correct credentials", async () => {
    const response = await fetch(`${BASE_URL}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        phoneNumber: PHONE_NUMBER,
        password: "supersecretpassword123",
      }),
    });

    assert.equal(response.status, 200);
    const body = await response.json() as any;
    assert.equal(body.success, true);
    assert.ok(body.token);
    assert.equal(body.user.phoneNumber, PHONE_NUMBER);
  });

  test("TC-AUTH-LGN-02: Deny login with incorrect password", async () => {
    const response = await fetch(`${BASE_URL}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        phoneNumber: PHONE_NUMBER,
        password: "wrongpassword",
      }),
    });

    assert.equal(response.status, 401);
    const body = await response.json() as any;
    assert.equal(body.error, "UNAUTHORIZED");
  });

  // ─── 3. Authorization Middleware tests ─────────────────────────────────────

  test("TC-AUTH-MW-01: Require valid token for protected endpoints", async () => {
    // 1. Fetching without Authorization header should fail
    const resNoToken = await fetch(`${BASE_URL}/medications`);
    assert.equal(resNoToken.status, 401);
    const bodyNoToken = await resNoToken.json() as any;
    assert.equal(bodyNoToken.error, "UNAUTHORIZED");

    // 2. Fetching with malformed token should fail
    const resBadToken = await fetch(`${BASE_URL}/medications`, {
      headers: { Authorization: "Bearer malformed.token.value" },
    });
    assert.equal(resBadToken.status, 401);

    // 3. Fetching with valid token should succeed (return empty array as user has no meds yet)
    // First, login to get a fresh token
    const loginRes = await fetch(`${BASE_URL}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        phoneNumber: PHONE_NUMBER,
        password: "supersecretpassword123",
      }),
    });
    const { token } = await loginRes.json() as any;

    const resValidToken = await fetch(`${BASE_URL}/medications`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(resValidToken.status, 200);
    const meds = await resValidToken.json() as any;
    assert.ok(Array.isArray(meds));
  });
});
