# Code0 Usage Log

Record of how Code0 was used while building ResolveIQ. Every entry records a real prompt, what Code0 suggested, what I changed, and how I verified it.

---

## Activity 1 – Backend Architecture
**Date/time:** 2026-12-15
**Prompt I gave Code0:**
> Create the Express backend in a /server folder per docs/SPEC.md sections 6.2 and 15: package.json (ES modules, dev/start scripts), src folder structure, app.js/server.js split, config/env.js env validation, config/db.js Mongoose connection, helmet/CORS/json limit, central error handler + 404, GET /api/v1/health, server/.env.example. No models, auth or ticket routes, no real .env.

**What Code0 suggested / plan:** (plan `6b20f737cefa7ecc4367c088`, see `.code0/tasks/`)
- `server/package.json` as an ES module, with `dev` (`node --watch`) and `start` scripts. Dependencies: express 5, mongoose, dotenv, helmet and cors.
- `src/` folders: config, controllers, models, routes, middleware, services, utils, validators and tests.
- `config/env.js` checks that PORT, MONGODB_URI, JWT_SECRET, CLIENT_URL and NODE_ENV are set. If any are missing it exits with a clear message, otherwise it exports a frozen `env` object.
- `config/db.js` connects with Mongoose and exits on failure. It also has `isDbConnected()`, which the health check uses.
- `middleware/errorHandler.js` handles 404s and all other errors, returning `{ success: false, message }`. The stack trace is shown only outside production. In production, 500 errors return a generic message. Bad JSON gets a 400 response and an oversized body gets a 413.
- `GET /api/v1/health` returns `{ success, status, db }`.
- `app.js` applies helmet, then CORS limited to CLIENT_URL, then `express.json` with a 100kb limit, then the routes, then the 404 handler, then the error handler. It never calls `listen`, so tests can import it.
- `server.js` validates the env, connects to the database, then starts listening.
- `server/.env.example` with placeholder values.

**What I accepted / changed and why:** Accepted as proposed. Code0 added a PORT number check beyond the plan. I kept it.

**How I verified it:**
- Code0's checks:
  1. `npm install` installs cleanly.
  2. `node --check` passes on every source file.
  3. Starting the server with no `.env` exits with the missing-variables message, not a stack trace.
  4. Calling the app in-process with `NODE_ENV=production` and no database: `GET /api/v1/health` returns 200 with `db: "disconnected"`, and `GET /nope` returns 404 with no stack trace.
- My own checks:
  - With my real `.env`, `npm run dev` connects to MongoDB Atlas and `GET /api/v1/health` returns `db: "connected"`.
  - An unknown route returns the 404 JSON response.
- Not yet verified: the 400 and 413 error responses. Tests in Phase 7 will cover them.
**Problems found and fixed:**
**Commit:**

---

## Activity 2 – Database Schema Development
**Date/time:**
**Prompt I gave Code0:**
**What Code0 suggested / plan:**
**What I accepted / changed and why:**
**How I verified it:**
**Problems found and fixed:**
**Commit:**

---

## Activity 3 – API Development
**Date/time:**
**Prompt I gave Code0:**
**What Code0 suggested / plan:**
**What I accepted / changed and why:**
**How I verified it:**
**Problems found and fixed:**
**Commit:**

---

## Activity 4 – Intelligent Assignment Logic
**Date/time:**
**Prompt I gave Code0:**
**What Code0 suggested / plan:**
**What I accepted / changed and why:**
**How I verified it:**
**Problems found and fixed:**
**Commit:**

---

## Activity 5 – Debugging and Testing
**Date/time:**
**Prompt I gave Code0:**
**What Code0 suggested / plan:**
**What I accepted / changed and why:**
**How I verified it:**
**Problems found and fixed:**
**Commit:**
