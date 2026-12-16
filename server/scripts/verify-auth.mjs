// Auth API verification: `npm run verify:auth`.
// Starts the real Express app in-process on a random port and calls it over HTTP.
// Runs ONLY against a throwaway database (resolveiq_verify) on the cluster in .env and drops that
// database at the end, even if a check fails. The dev data is never read or written.
import express from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { env } from "../src/config/env.js";
import app from "../src/app.js";
import { User } from "../src/models/index.js";
import { authenticate } from "../src/middleware/auth.js";
import { requireRole } from "../src/middleware/requireRole.js";
import { errorHandler } from "../src/middleware/errorHandler.js";
import { signToken } from "../src/services/authService.js";
import { sendSuccess } from "../src/utils/response.js";
import { ROLES } from "../src/utils/constants.js";
import { spawnSync } from "node:child_process";

// Loads src/config/env.js in a fresh Node process with exactly these variables (dotenv only fills
// variables that are missing, so the real server/.env never overrides them).
const ENV_MODULE = new URL("../src/config/env.js", import.meta.url).href;
function loadEnvWith(jwtSecret) {
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", `await import(${JSON.stringify(ENV_MODULE)})`], {
    encoding: "utf8",
    env: {
      ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}),
      PORT: "5000",
      MONGODB_URI: "mongodb://127.0.0.1:1/unused",
      CLIENT_URL: "http://localhost:5173",
      NODE_ENV: "test",
      JWT_SECRET: jwtSecret,
    },
  });
  return { code: result.status, stderr: result.stderr ?? "" };
}

const VERIFY_DB = "resolveiq_verify";
const INVALID_CREDENTIALS = "Invalid email or password";

let passed = 0;
let failed = 0;

function report(ok, label, detail) {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${!ok && detail ? `  (${detail})` : ""}`);
}

// fn returns true/false, or { ok, detail }. A thrown error counts as FAIL; the run continues.
async function check(label, fn) {
  try {
    const result = await fn();
    const ok = typeof result === "object" && result !== null ? result.ok : result;
    report(Boolean(ok), label, result?.detail);
  } catch (error) {
    report(false, label, `threw: ${error.message}`);
  }
}

let baseUrl;
async function call(method, path, { body, token, authorization } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  if (authorization !== undefined) headers.Authorization = authorization;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  return { status: res.status, body: json, text };
}

const summary = (r) => `${r.status} ${r.text.slice(0, 200)}`;
const leaksPassword = (r) => /password|\$2[aby]\$/.test(r.text.replace(/"message":"[^"]*"/g, ""));
const hasFieldError = (r, field) =>
  r.status === 400 &&
  r.body?.success === false &&
  r.body.message === "Validation failed" &&
  r.body.errors?.some((e) => e.field === field && typeof e.message === "string");

async function runChecks() {
  // Counts requests to the rate-limited endpoints (register + login share 10 per 15 min).
  let limited = 0;
  const auth = (path, body) => {
    limited++;
    return call("POST", `/api/v1/auth/${path}`, { body });
  };

  // ---------- Startup: JWT_SECRET must be at least 32 characters ----------
  const secret31 = "Zq8vLm3rTx".repeat(4).slice(0, 31);
  const short = loadEnvWith(secret31);
  await check("Startup: JWT_SECRET of 31 characters refuses to start (exit 1)", () => ({
    ok: short.code === 1 && /JWT_SECRET must be at least 32 characters \(it has 31\)/.test(short.stderr),
    detail: `exit ${short.code}: ${short.stderr}`,
  }));
  await check("Startup: the error message never prints the secret", () => !short.stderr.includes(secret31));
  const exact = loadEnvWith("Zq8vLm3rTx".repeat(4).slice(0, 32));
  await check("Startup: JWT_SECRET of exactly 32 characters starts (exit 0)", () => ({
    ok: exact.code === 0 && exact.stderr === "",
    detail: `exit ${exact.code}: ${exact.stderr}`,
  }));
  const padded = loadEnvWith(`        ${secret31}        `);
  await check("Startup: surrounding spaces don't count towards the 32", () => ({
    ok: padded.code === 1 && /it has 31/.test(padded.stderr),
    detail: `exit ${padded.code}: ${padded.stderr}`,
  }));

  // ---------- Shared response shape ----------
  await check("Health uses { success, data }", async () => {
    const r = await call("GET", "/api/v1/health");
    return { ok: r.status === 200 && r.body?.success === true && r.body.data?.status === "ok", detail: summary(r) };
  });
  await check("Unknown route: 404 { success: false, message }", async () => {
    const r = await call("GET", "/api/v1/nope");
    return { ok: r.status === 404 && r.body?.success === false && typeof r.body.message === "string", detail: summary(r) };
  });

  // ---------- Register ----------
  const reg = await auth("register", {
    name: "Verify Customer",
    email: "  Verify.Customer@Example.TEST ",
    password: "Secret123",
    role: "ADMIN",
    isActive: false,
  });
  await check("Register: 201 { success, data: { token, user } }", () => ({
    ok: reg.status === 201 && reg.body?.success === true && !!reg.body.data?.token && !!reg.body.data?.user,
    detail: summary(reg),
  }));
  const customer = reg.body?.data?.user;
  const customerToken = reg.body?.data?.token;
  await check("Register: role ADMIN in body ignored, user is CUSTOMER", () => customer?.role === "CUSTOMER");
  await check("Register: isActive false in body ignored, user is active", async () => {
    const dbUser = await User.findById(customer?._id).lean();
    return { ok: customer?.isActive === true && dbUser?.isActive === true && dbUser?.role === "CUSTOMER", detail: JSON.stringify(dbUser) };
  });
  await check("Register: email trimmed and lowercased", () => ({
    ok: customer?.email === "verify.customer@example.test",
    detail: customer?.email,
  }));
  await check("Register: response has no password or hash", () => ({ ok: !leaksPassword(reg), detail: reg.text }));

  const dup = await auth("register", { name: "Dup", email: "VERIFY.customer@example.test", password: "Secret123" });
  await check("Register: duplicate email returns 409", () => ({
    ok: dup.status === 409 && dup.body?.success === false && dup.body.message === "Email is already registered",
    detail: summary(dup),
  }));

  const badEmail = await auth("register", { name: "X", email: "not-an-email", password: "Secret123" });
  await check("Register: invalid email returns 400 with errors[email]", () => ({ ok: hasFieldError(badEmail, "email"), detail: summary(badEmail) }));
  const shortPw = await auth("register", { name: "X", email: "short@example.test", password: "abc12" });
  await check("Register: password under 8 characters returns 400 with errors[password]", () => ({ ok: hasFieldError(shortPw, "password"), detail: summary(shortPw) }));
  const noNumber = await auth("register", { name: "", email: "nonum@example.test", password: "abcdefghij" });
  await check("Register: password without a number returns 400 with errors[password]", () => ({
    ok: hasFieldError(noNumber, "password") && /number/.test(noNumber.body.errors.find((e) => e.field === "password").message),
    detail: summary(noNumber),
  }));
  await check("Register: empty name reported in the same response", () => ({ ok: hasFieldError(noNumber, "name"), detail: summary(noNumber) }));
  const longPw = await auth("register", { name: "X", email: "long@example.test", password: `a1${"b".repeat(71)}` });
  await check("Register: password over 72 bytes returns 400 with errors[password]", () => ({ ok: hasFieldError(longPw, "password"), detail: summary(longPw) }));

  // ---------- Login ----------
  const login = await auth("login", { email: "Verify.Customer@example.test", password: "Secret123" });
  await check("Login: 200 { token, user }", () => ({
    ok: login.status === 200 && login.body?.success === true && !!login.body.data?.token && login.body.data?.user?.email === "verify.customer@example.test",
    detail: summary(login),
  }));
  await check("Login: response has no password or hash", () => ({ ok: !leaksPassword(login), detail: login.text }));
  await check("Login: token payload is { sub, role } and expires in 1 day", () => {
    const decoded = jwt.verify(login.body.data.token, env.jwtSecret);
    const keys = Object.keys(decoded).sort().join(",");
    return {
      ok: keys === "exp,iat,role,sub" && decoded.sub === customer._id && decoded.role === "CUSTOMER" && decoded.exp - decoded.iat === 86400,
      detail: JSON.stringify(decoded),
    };
  });

  const timed = async (fn) => {
    const start = performance.now();
    const r = await fn();
    return [r, performance.now() - start];
  };
  const [wrongPw, wrongMs] = await timed(() => auth("login", { email: "verify.customer@example.test", password: "Wrong1234" }));
  const [unknown, unknownMs] = await timed(() => auth("login", { email: "nobody@example.test", password: "Secret123" }));
  await check("Login: unknown email still pays the bcrypt cost (no timing oracle)", () => ({
    ok: unknownMs >= wrongMs * 0.5,
    detail: `unknown ${unknownMs.toFixed(0)} ms vs wrong password ${wrongMs.toFixed(0)} ms`,
  }));
  await check("Login: wrong password returns 401 'Invalid email or password'", () => ({
    ok: wrongPw.status === 401 && wrongPw.body?.message === INVALID_CREDENTIALS,
    detail: summary(wrongPw),
  }));
  await check("Login: unknown email returns the identical 401 response", () => ({
    ok: unknown.status === 401 && unknown.body?.message === INVALID_CREDENTIALS,
    detail: summary(unknown),
  }));

  await User.create({ name: "Inactive", email: "inactive@example.test", password: "Secret123", isActive: false });
  const inactive = await auth("login", { email: "inactive@example.test", password: "Secret123" });
  await check("Login: inactive user gets 403", () => ({ ok: inactive.status === 403 && inactive.body?.success === false, detail: summary(inactive) }));

  // ---------- authenticate (/me) ----------
  const me = await call("GET", "/api/v1/auth/me", { token: customerToken });
  await check("/me: valid token returns 200 with the user", () => ({
    ok: me.status === 200 && me.body?.data?.user?._id === customer._id,
    detail: summary(me),
  }));
  await check("/me: response has no password or hash", () => ({ ok: !leaksPassword(me), detail: me.text }));

  const noToken = await call("GET", "/api/v1/auth/me");
  const badScheme = await call("GET", "/api/v1/auth/me", { authorization: "Basic abc" });
  const garbage = await call("GET", "/api/v1/auth/me", { token: "not.a.jwt" });
  const wrongSecret = await call("GET", "/api/v1/auth/me", {
    token: jwt.sign({ sub: customer._id, role: "ADMIN" }, "not-the-real-secret", { expiresIn: "1d" }),
  });
  const expired = await call("GET", "/api/v1/auth/me", {
    token: jwt.sign({ sub: customer._id, role: "CUSTOMER", exp: Math.floor(Date.now() / 1000) - 60 }, env.jwtSecret),
  });
  const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString("base64url");
  const noneAlg = await call("GET", "/api/v1/auth/me", {
    token: `${b64({ alg: "none", typ: "JWT" })}.${b64({ sub: customer._id, role: "ADMIN", exp: Math.floor(Date.now() / 1000) + 3600 })}.`,
  });

  await check("/me: missing token returns 401 'no token provided'", () => ({ ok: noToken.status === 401 && /no token provided/.test(noToken.body?.message), detail: summary(noToken) }));
  await check("/me: non-Bearer header returns 401", () => ({ ok: badScheme.status === 401 && /Bearer/.test(badScheme.body?.message), detail: summary(badScheme) }));
  await check("/me: malformed token returns 401 'Invalid token'", () => ({ ok: garbage.status === 401 && garbage.body?.message === "Invalid token", detail: summary(garbage) }));
  await check("/me: token signed with another secret returns 401 'Invalid token'", () => ({ ok: wrongSecret.status === 401 && wrongSecret.body?.message === "Invalid token", detail: summary(wrongSecret) }));
  await check("/me: alg 'none' token returns 401 'Invalid token'", () => ({ ok: noneAlg.status === 401 && noneAlg.body?.message === "Invalid token", detail: summary(noneAlg) }));
  await check("/me: expired token returns 401 with an 'expired' message", () => ({ ok: expired.status === 401 && /expired/.test(expired.body?.message), detail: summary(expired) }));
  await check("/me: token without exp but older than 1 day returns 401 'expired'", async () => {
    const old = jwt.sign({ sub: customer._id, role: "CUSTOMER", iat: Math.floor(Date.now() / 1000) - 2 * 86400 }, env.jwtSecret);
    const r = await call("GET", "/api/v1/auth/me", { token: old });
    return { ok: r.status === 401 && /expired/.test(r.body?.message), detail: summary(r) };
  });
  await check("/me: the 401 messages are distinct for missing / invalid / expired", () =>
    new Set([noToken.body?.message, garbage.body?.message, expired.body?.message]).size === 3);

  // ---------- requireRole ----------
  const admin = await User.create({ name: "Verify Admin", email: "admin@example.test", password: "Secret123", role: ROLES.ADMIN });
  const asCustomer = await call("GET", "/__verify/admin-only", { token: customerToken });
  const asAdmin = await call("GET", "/__verify/admin-only", { token: signToken(admin) });
  await check("requireRole(ADMIN): CUSTOMER gets 403", () => ({ ok: asCustomer.status === 403 && asCustomer.body?.success === false, detail: summary(asCustomer) }));
  await check("requireRole(ADMIN): ADMIN gets 200", () => ({ ok: asAdmin.status === 200 && asAdmin.body?.success === true, detail: summary(asAdmin) }));
  await check("requireRole: role comes from the database, not the token", async () => {
    // Token claims ADMIN but the stored user is a CUSTOMER.
    const forged = jwt.sign({ sub: customer._id, role: "ADMIN" }, env.jwtSecret, { expiresIn: "1d" });
    const r = await call("GET", "/__verify/admin-only", { token: forged });
    return { ok: r.status === 403, detail: summary(r) };
  });

  // ---------- Logout ----------
  const logout = await call("POST", "/api/v1/auth/logout", { token: customerToken });
  await check("Logout: 200", () => ({ ok: logout.status === 200 && logout.body?.success === true, detail: summary(logout) }));
  const logoutNoToken = await call("POST", "/api/v1/auth/logout");
  await check("Logout: without a token returns 401", () => logoutNoToken.status === 401);

  // ---------- Deactivated / deleted after login ----------
  await User.updateOne({ _id: customer._id }, { isActive: false });
  const deactivated = await call("GET", "/api/v1/auth/me", { token: customerToken });
  await check("/me: user deactivated after login is blocked immediately (403)", () => ({ ok: deactivated.status === 403, detail: summary(deactivated) }));
  await User.deleteOne({ _id: admin._id });
  const deleted = await call("GET", "/api/v1/auth/me", { token: signToken(admin) });
  await check("/me: deleted user returns 401 'User no longer exists'", () => ({ ok: deleted.status === 401 && deleted.body?.message === "User no longer exists", detail: summary(deleted) }));

  // ---------- Rate limit (register + login share 10 per 15 minutes) ----------
  while (limited < 10) {
    const r = await auth("login", { email: "nobody@example.test", password: "Secret123" });
    if (r.status === 429) {
      report(false, `Rate limit: request ${limited} was already limited`, summary(r));
      return;
    }
  }
  const over = await auth("register", { name: "X", email: "late@example.test", password: "Secret123" });
  await check(`Rate limit: request ${limited} gets 429 JSON`, () => ({
    ok: over.status === 429 && over.body?.success === false && /Too many attempts/.test(over.body?.message),
    detail: summary(over),
  }));
  await check("Rate limit: register blocked too (no user created)", async () => !(await User.exists({ email: "late@example.test" })));
}

async function main() {
  if (env.isProduction) {
    console.error("FAIL  Refusing to run: NODE_ENV is production.");
    process.exitCode = 1;
    return;
  }

  try {
    await mongoose.connect(env.mongodbUri, { dbName: VERIFY_DB });
  } catch (error) {
    console.error(`FAIL  Could not connect to MongoDB: ${error.message}`);
    process.exitCode = 1;
    return;
  }

  // Safety guard: never write anywhere except the throwaway database.
  if (mongoose.connection.name !== VERIFY_DB) {
    console.error(`FAIL  Connected to "${mongoose.connection.name}", expected "${VERIFY_DB}". Nothing was written.`);
    await mongoose.disconnect();
    process.exitCode = 1;
    return;
  }
  console.log(`Using throwaway database "${VERIFY_DB}" (dev data is not touched)\n`);

  // The real app, plus one test-only route for requireRole (there are no role-protected routes yet).
  const testApp = express();
  testApp.get("/__verify/admin-only", authenticate, requireRole(ROLES.ADMIN), (req, res) =>
    sendSuccess(res, 200, { ok: true }));
  testApp.use(app);
  testApp.use(errorHandler);

  let server;
  try {
    await mongoose.connection.dropDatabase(); // leftovers from an interrupted run
    await User.syncIndexes(); // unique email index
    server = await new Promise((resolve) => {
      const s = testApp.listen(0, "127.0.0.1", () => resolve(s));
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
    await runChecks();
  } catch (error) {
    report(false, "Unexpected error during checks", error.stack);
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    try {
      await mongoose.connection.dropDatabase();
      const remaining = await mongoose.connection.db.listCollections().toArray();
      report(remaining.length === 0, `Cleanup: "${VERIFY_DB}" dropped`, `${remaining.length} collections left`);
    } catch (error) {
      report(false, `Cleanup: "${VERIFY_DB}" dropped`, error.message);
    }
    await mongoose.disconnect();
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exitCode = failed === 0 ? 0 : 1;
}

await main();
