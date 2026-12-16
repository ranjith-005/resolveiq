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
**Date/time:** 2026-12-15
**Prompt I gave Code0:**
> Phase 4 of ResolveIQ: the intelligent processing module (docs/SPEC.md sections 4.3, 4.4, 4.5, 8.4, 9.1, 9.2, 9.3). Read those sections and the existing ticket code first. Show me the plan and wait for my approval before writing code. Work on the current branch phase-4-intelligence.
> 1. Classification service: normalize title + description, match weighted keyword rules per category, rules kept as data in one file, return { category, confidence, matchedRules }, GENERAL + low-confidence flag below a proposed threshold, behind a classifier interface so an ML/LLM classifier can replace it.
> 2. Priority service: critical/urgency keywords + category rules, satisfying the spec table (service unavailable → CRITICAL, payment deducted but order failed → HIGH, account access → HIGH, minor feature issue → MEDIUM, information request → LOW); return { priority, reason, matchedConditions }.
> 3. Assignment service: eligible = active AVAILABLE agents supporting the category; workload = ASSIGNED/IN_PROGRESS/WAITING_FOR_CUSTOMER tickets; score = expertise − workload penalty (propose numbers); deterministic tie-break; no agent → unassigned + needsAttention.
> 4. Wire into POST /tickets: store suggested vs final category/priority, auto-assign and log, SLA from the final priority.
> 5. Endpoints: POST /tickets/:id/recommend-assignment (ADMIN, read-only), POST /tickets/:id/assign (ADMIN, manual override or recommendation, atomic with 409), POST /tickets/classify-preview (CUSTOMER, ADMIN, saves nothing).
> 6. scripts/verify-intelligence.mjs covering the spec examples, 2+ cases per category, workload balancing, ineligible agents, tie-break, read-only recommend, manual override, 400/403 cases and concurrent assign; verify:models, verify:auth and verify:tickets must still pass. Do not commit until I've reviewed the plan and the verify output.

**What Code0 suggested / plan:** (plan `6b2120cba25f3964b64aefbf`, see `.code0/tasks/`)
- Before planning, Code0 asked me four questions. My answers:
  - Customers' category is honoured but their priority is not.
  - Replace AGENT_ASSIGNED with TICKET_ASSIGNED, TICKET_REASSIGNED and NEEDS_ATTENTION_FLAGGED.
  - Hide suggestedCategory, suggestedPriority and needsAttention from customers.
  - "You decide" on flagging low-confidence classifications. Code0 chose to flag them.
- Rules are kept as data in `src/intelligence/rules.js`.
  - Weighted keyword rules per category.
  - Classification confidence = (winning score ÷ total score) × min(1, winning score ÷ 4). Below 0.4 the result is GENERAL with a low-confidence flag.
  - Priority rules map the spec table. If none match, GENERAL defaults to LOW and every other category to MEDIUM.
- The classifier interface is async, with `classifyTicket`, `setClassifier` and `ruleBasedClassifier`.
- Assignment score = 10 for supporting the category, + 2 for a specialist (≤ 2 categories), − 3 per active ticket. Ties are broken by lower workload, then older account, then `_id`.
- Assignment is a single conditional write, so a concurrent assign gets a 409. Auto-assignment runs as a SYSTEM actor through the existing status-transition table.

**What I accepted / changed and why:** I accepted the plan. After the security review, Code0 made these changes:
- In classify-preview, customers now see only the suggested category, not the priority, reasons or matched keywords. Showing those told them which words raise their priority and SLA.
- A customer ticket that becomes CRITICAL from its text alone is flagged (`needsAttention` plus a NEEDS_ATTENTION_FLAGGED entry) so an admin confirms it. It keeps the CRITICAL SLA in the meantime.
- Assignment reasons (agent workload, availability and scores) are kept in the log but hidden from customers' activity view. Before this they were in the visible description.
- Two extra HIGH priority rules beyond the spec table: duplicate charge and fraud/unauthorised activity.

**How I verified it:** All four scripts ran against the throwaway `resolveiq_verify` database, which was dropped afterwards.
- `npm --prefix server run verify:intelligence`: 80 passed, 0 failed.
- `npm --prefix server run verify:tickets`: 111 passed, 0 failed. Five expectations were updated on purpose, because classification now sets the category and priority.
- `npm --prefix server run verify:auth`: 40 passed, 0 failed.
- `npm --prefix server run verify:models`: 48 passed, 0 failed.

**Problems found and fixed:**
- The security review found a medium issue: customers could raise their own priority and SLA through the ticket text, and classify-preview showed them which words work. Fixed with the category-only preview and the CRITICAL flag. It also found a low issue: assignment reasons leaked to customers. Fixed by hiding them.
- One new verify check first failed because of a bug in the check itself: a case-insensitive "BUSY" match hit the agent's name, "Dina Busy". The check was tightened; the code was correct.
- **Known limitation:** customers can still get HIGH priority, and a shorter SLA, by using words like "password" or "hacked" in their ticket. Only CRITICAL is flagged for admin confirmation. Keyword rules are explainable, but anyone who knows the words can game them. Options include flagging customer-raised HIGH as well, weighing the customer's history, or moving to a trained classifier behind the existing interface.

**Commit:** `fbfb230` Phase 4: classification, priority and assignment services, assign/recommend/classify-preview endpoints, verify:intelligence

---

## Activity 5 – Debugging and Testing
**Date/time:**
**Prompt I gave Code0:**
**What Code0 suggested / plan:**
**What I accepted / changed and why:**
**How I verified it:**
**Problems found and fixed:**
**Commit:**

---

## Work done without Code0 (Claude Code)
**Date:** 2026-12-15
**Why:** The Code0 usage limit was reached after Phase 4. To stay within the 72-hour window, the remaining work was built with Claude Code (Anthropic's CLI agent), which the assessment lists as a tool Code0 works alongside. Nothing below is claimed as Code0 output.

**What was built:**
- Phase 5 API: agent APIs (`/agents`, `/agents/me/tickets`, `/agents/:id/workload`, `/agents/:id/availability`), admin management (`/users`, `/users/:id/status`, `POST/PATCH /agents`), SLA configuration (`/sla-configurations`), `PATCH /auth/me`, and analytics (`/analytics/*`) using MongoDB aggregation. `GET /tickets/:id` now also returns `allowedStatuses` for the UI.
- `scripts/verify-phase5.mjs` (`npm run verify:phase5`) with a hand-calculated dataset.
- Jest + Supertest suite in `server/src/tests` (`npm test`) covering SPEC section 12.
- React frontend in `client/`, `docs/API.md`, `render.yaml`, `client/vercel.json`, README.

**How it was verified:**
- `npm run verify:phase5`: 92 passed, 0 failed (includes the `overdue` / `needsAttention` list filters added for the dashboard cards).
- Regression: `verify:models` 48/0, `verify:auth` 44/0, `verify:tickets` 116/0, `verify:intelligence` 85/0.
- `npm test` (server): 5 suites, 42 tests passed.
- Client: `npm run lint` clean, `npm test` 36 tests passed, `npm run build` succeeds. A browser walkthrough of the full flow (customer creates ticket with category preview -> admin recommends/assigns -> agent public reply + internal note -> resolve -> customer closes -> analytics update) was run against the local API by a Claude Code sub-agent; the customer did not receive the internal note.
- Windows Application Control on this machine blocked the native binaries of Vite 8.4 and oxlint, so the client pins Vite 8.3.8 and uses ESLint.
- Problem found: `mongodb-memory-server` could not start its MongoDB binary on this Windows machine (`spawn UNKNOWN`), so the Jest suite uses a throwaway `resolveiq_test` database on the same Atlas cluster and drops it after each file.
- Problem found: `npm install` of Jest failed because `@babel/core` 7.29.20 depends on an unpublished `@babel/helpers` version; fixed with an `overrides` pin to `@babel/core` 7.29.19 in `server/package.json`.
- Problem found (Phase 7 walkthrough): `node --watch` restarted the dev API whenever antivirus touched files in `node_modules`, killing in-flight requests (a ticket submit hung). Fixed by watching only `src/` (`node --watch-path=src`).
- Phase 6/7: `docs/ARCHITECTURE.md` (diagrams), screenshots in `docs/screenshots/` taken from the running app on seeded demo data, secrets scan of every file to be committed (no `.env`, connection string, password or JWT secret found), and a final run of every check: verify scripts 48/44/116/85/92, server Jest 42/42, client lint clean, client tests 36/36, client build OK.

---

## Work done without Code0 (Claude Code): multichannel intake, orders in tickets, proactive outreach
**Date:** 2026-12-16
**Why:** After comparing ResolveIQ with an article on e-commerce support challenges (ever-help.com), two gaps were chosen to close: support quality across channels (only the web form could create tickets) and order tracking inside support (agents couldn't see the order). The article's third suggestion for order tracking, proactive outreach, was added too. Built with Claude Code, not Code0; nothing here is claimed as Code0 output.

**What was built:**
- `channel` on tickets (`WEB`, `EMAIL`, `SYSTEM`). Every channel goes through one shared `openTicket()` in `ticket.service.js`, so classification, priority, SLA, activity log and auto-assignment are identical whatever the source.
- Email-to-ticket: `POST /api/v1/inbound/email` (`{ from, subject, text }`, shared-secret header `X-Inbound-Secret`). Only active customers are accepted; `[TKT-1234]` in the subject threads the email onto that customer's ticket as a reply; quoted history is stripped; an `ORD-1234` of that customer is linked.
- `Order` model, demo orders in the seed, `GET /api/v1/orders`, optional `orderId` on ticket creation (must be the customer's own), and the order (payment status/reference, courier, tracking timeline) on the ticket page.
- Proactive outreach: `POST /api/v1/inbound/order-events`. When an order moves into DELAYED, DELIVERY_FAILED or payment FAILED, a `SYSTEM` ticket is opened for the customer (rules in `OUTREACH_RULES`, `intelligence/rules.js`), one per order problem.
- Channel filter and badges in the UI, "Tickets by channel" chart, `npm run simulate:email` / `simulate:order` scripts, docs (README, API.md, ARCHITECTURE.md), `INBOUND_SECRET` in `.env.example` and `render.yaml`.

**How it was verified:**
- New Jest file `channels.test.js`: 19 tests. Full server suite: 6 suites, 61/61 passed. `verify:models` 48/0, `verify:auth` 44/0, `verify:tickets` 116/0, `verify:intelligence` 85/0, `verify:phase5` 92/0.
- Client: lint clean, 43/43 tests (7 new), build OK.
- Live run against the reseeded dev database: email → TKT created with ORD-5003 linked; `[TKT-1001]` reply → comment on TKT-1001; unknown sender → rejected; ORD-5005 DELIVERY_FAILED and ORD-5006 payment FAILED → proactive tickets (payment one auto-assigned to the payments agent; delivery one flagged because the only delivery agent is OFFLINE); DELAYED on ORD-5003 → skipped because it already had an open ticket. Checked in the browser as admin and customer, including the order picker.

**Problems found and fixed:**
- Live check showed "Upi" as the payment method label, "Rs 1299" in the outreach text and "order ORD-5006 is FAILED" in the activity line; fixed to "UPI", "₹1,299.00" and "payment FAILED on order ORD-5006".
- Correction: real email providers (SendGrid, Mailgun, Postmark) each post their own payload format, not `{ from, subject, text }`; the docs now say an adapter is needed in front. The endpoint is not connected to a real provider in this repository.
