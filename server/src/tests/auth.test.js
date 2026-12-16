// SPEC 12.1 Authentication testing
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { User } from "../models/index.js";
import { api, auth, startDb, clearDb, stopDb, createCustomer, createAgent, createAdmin } from "./helpers.js";

beforeAll(startDb);
afterEach(clearDb);
afterAll(stopDb);

const newUser = { name: "Nina New", email: "nina@test.dev", password: "Secret123" };

describe("Registration", () => {
  test("valid registration returns 201, a token and a CUSTOMER without the password", async () => {
    const res = await api().post("/api/v1/auth/register").send(newUser);
    expect(res.status).toBe(201);
    expect(res.body.data.token).toEqual(expect.any(String));
    expect(res.body.data.user).toMatchObject({ email: "nina@test.dev", role: "CUSTOMER" });
    expect(res.body.data.user.password).toBeUndefined();
    const stored = await User.findOne({ email: "nina@test.dev" }).select("+password").lean();
    expect(stored.password).not.toBe(newUser.password); // hashed
  });

  test("role and isActive in the body are ignored", async () => {
    const res = await api().post("/api/v1/auth/register").send({ ...newUser, role: "ADMIN", isActive: false });
    expect(res.status).toBe(201);
    expect(res.body.data.user).toMatchObject({ role: "CUSTOMER", isActive: true });
  });

  test("duplicate email returns 409", async () => {
    await createCustomer({ email: "nina@test.dev" });
    const res = await api().post("/api/v1/auth/register").send({ ...newUser, email: "NINA@test.dev" });
    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
  });

  test("weak password returns 400 with a field error", async () => {
    const res = await api().post("/api/v1/auth/register").send({ ...newUser, password: "short" });
    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual(expect.arrayContaining([expect.objectContaining({ field: "password" })]));
  });
});

describe("Login", () => {
  test("valid credentials return a token", async () => {
    await createCustomer();
    const res = await api().post("/api/v1/auth/login").send({ email: "carlos@test.dev", password: "Customer@123" });
    expect(res.status).toBe(200);
    expect(res.body.data.token).toEqual(expect.any(String));
  });

  test("wrong password and unknown email give the same 401", async () => {
    await createCustomer();
    const wrong = await api().post("/api/v1/auth/login").send({ email: "carlos@test.dev", password: "Wrong1234" });
    const unknown = await api().post("/api/v1/auth/login").send({ email: "nobody@test.dev", password: "Wrong1234" });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.message).toBe(unknown.body.message);
  });

  test("deactivated account gets 403", async () => {
    await createCustomer({ isActive: false });
    const res = await api().post("/api/v1/auth/login").send({ email: "carlos@test.dev", password: "Customer@123" });
    expect(res.status).toBe(403);
  });
});

describe("Tokens", () => {
  test("missing token returns 401", async () => {
    const res = await api().get("/api/v1/auth/me");
    expect(res.status).toBe(401);
  });

  test("expired token returns 401", async () => {
    const user = await createCustomer();
    const expired = jwt.sign({ sub: user.id, role: user.role, exp: Math.floor(Date.now() / 1000) - 60 }, env.jwtSecret, {
      algorithm: "HS256",
    });
    const res = await api().get("/api/v1/auth/me").set("Authorization", `Bearer ${expired}`);
    expect(res.status).toBe(401);
  });

  test("token signed with another secret returns 401", async () => {
    const user = await createCustomer();
    const forged = jwt.sign({ sub: user.id, role: "ADMIN" }, "not-the-real-secret-not-the-real-secret", { algorithm: "HS256" });
    const res = await api().get("/api/v1/auth/me").set("Authorization", `Bearer ${forged}`);
    expect(res.status).toBe(401);
  });

  test("valid token returns the current user", async () => {
    const user = await createCustomer();
    const res = await api().get("/api/v1/auth/me").set(auth(user));
    expect(res.status).toBe(200);
    expect(res.body.data.user.email).toBe("carlos@test.dev");
  });
});

describe("Role-based access", () => {
  test("customer cannot open admin endpoints (403)", async () => {
    const customer = await createCustomer();
    for (const path of ["/api/v1/users", "/api/v1/agents", "/api/v1/sla-configurations", "/api/v1/analytics/overview"]) {
      const res = await api().get(path).set(auth(customer));
      expect(res.status).toBe(403);
    }
  });

  test("agent cannot assign tickets or manage users (403)", async () => {
    const agent = await createAgent();
    expect((await api().get("/api/v1/users").set(auth(agent))).status).toBe(403);
    const res = await api().post("/api/v1/tickets/TKT-1001/assign").set(auth(agent)).send({});
    expect(res.status).toBe(403);
  });

  test("role comes from the database, not the token", async () => {
    const customer = await createCustomer();
    const tokenClaimsAdmin = jwt.sign({ sub: customer.id, role: "ADMIN" }, env.jwtSecret, { algorithm: "HS256", expiresIn: "1h" });
    const res = await api().get("/api/v1/users").set("Authorization", `Bearer ${tokenClaimsAdmin}`);
    expect(res.status).toBe(403);
  });

  test("admin can open admin endpoints", async () => {
    const admin = await createAdmin();
    expect((await api().get("/api/v1/users").set(auth(admin))).status).toBe(200);
  });
});
