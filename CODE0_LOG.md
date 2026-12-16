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

**Problems found and fixed:** None at this stage.

**Commit:** `5d96ca9` Phase 1: Express backend scaffold, env validation, health check ([PR #1](https://github.com/ranjith-005/resolveiq/pull/1))

---

## Activity 2 – Database Schema Development
**Date/time:** 2026-12-15, 14:28–14:42
**Prompt I gave Code0:** (as Code0 recorded it in `.code0/tasks/6b20fd4b64032c3550540171.md`)
> Create the Mongoose models in server/src/models from SPEC sections 4, 6.3 and 7: shared constants in utils/constants.js; User (bcrypt pre-save, comparePassword, toJSON hides password/__v); Ticket with atomic Counter-based TKT-1001 IDs, needsAttention and indexes; Comment; ActivityLog (createdAt only); SLAConfiguration; and an idempotent seed script (npm run seed, refuses in production) with demo users, SLA configs, ~10 tickets, comments and activity logs. No routes, controllers or auth.

Follow-up reply, after Code0 reported it couldn't run the model checks:
> Yes, put the helper in the repo at server/scripts/verify-models.mjs and resubmit. Condition: it must not touch the dev data. Make it connect to a separate database named resolveiq_verify (same cluster, override dbName), create whatever it needs, and drop that database at the end even if a check fails. It should print a clear PASS/FAIL line per check and exit with code 1 if any check fails. Add "verify:models": "node scripts/verify-models.mjs" to package.json scripts. Also delete src/models/.gitkeep in the same plan.

**What Code0 suggested / plan:** (plan `6b20fd4b64032c3550540171`)
- **Shared enums in `utils/constants.js`:** roles, statuses, categories, priorities, visibilities and activity actions.
- **User model:** bcrypt cost-10 hashing in a pre-save hook, `password` with `select: false`, `comparePassword()`, and `toJSON` that strips `password` and `__v`.
- **Ticket model:** a `Counter` collection with an atomic `$inc` gives `TKT-1001` style IDs. It also has `needsAttention`, a unique `ticketId`, 4 query indexes and a text index on title + description.
- **Other models:** Comment (PUBLIC/INTERNAL, `createdAt` only), ActivityLog (`createdAt` only, `performedBy` null for system actions) and SLAConfiguration (one per priority).
- **`npm run seed`:** idempotent and refuses to run in production. It creates 7 users, 4 SLA configs, 10 tickets, 8 comments and 52 activity logs.
- **Revised plan for the checks:** `scripts/verify-models.mjs` connects with `dbName: "resolveiq_verify"`. It refuses to write if it's connected to any other database or if `NODE_ENV=production`, and drops the database in a `finally` block.

**What I accepted / changed and why:**
- **Models and seed:** accepted as proposed.
- **Where the checks run:** Code0 first ran the model checks with a helper outside the repo, which it couldn't write. Code0 offered two options: leave these checks to the later Jest tests, or commit the helper. I chose to commit it, with the conditions in the follow-up reply. That way the checks can be rerun at any time and can never touch the dev data.

**How I verified it:**
- **Code0's checks before the helper:** syntax check, the production refusal, and two seed runs that both gave the same counts (7 users, 4 SLA configs, 10 tickets, 8 comments, 52 logs, 1 counter). This shows the seed is idempotent.
- **`npm run verify:models`:** 48 passed, 0 failed. This includes bcrypt `$2b$10$` hashes, `TKT-1001`/`TKT-1002`, 20 concurrent creates getting distinct IDs, all 5 ticket indexes and the cleanup of `resolveiq_verify`. Rerun on 2026-12-16 at commit `57e3f0d`: same result.

**Problems found and fixed:**
- Code0 couldn't write the verification helper outside the repo, so the model checks didn't run the first time. Fixed by moving the helper into the repo.
- Code0's commit `57e3f0d` added the script but left out the `verify:models` entry in `package.json` and the `.gitkeep` deletion. Without them, `npm run verify:models` wouldn't work on `main`. Both were committed separately in `3bcf91b`.

**Commit:** `52eed90` Phase 2: Mongoose models, ticket ID counter and seed script ([PR #2](https://github.com/ranjith-005/resolveiq/pull/2)); `57e3f0d` + `3bcf91b` model verification script ([PR #3](https://github.com/ranjith-005/resolveiq/pull/3))

---

## Activity 3 – API Development
**Date/time:** 2026-12-15, 14:50–15:26
**Prompt I gave Code0:** two prompts, one for auth and one for tickets and comments, as Code0 recorded them in `.code0/tasks/`.

Phase 3A, auth (`6b2105d5d7eb80308e130b4d`):
> Implement authentication in server/src (routes -> controllers -> services -> models, validators in src/validators): install express-validator, jsonwebtoken, express-rate-limit; unified response shape + utils/ApiError + validate middleware; POST /api/v1/auth/register, /login, /logout, GET /me; JWT {sub, role} 1 day; middleware/auth.js and requireRole.js; rate-limit register/login 10/15min; trust proxy in production. Per docs/SPEC.md sections 4.1, 8.1 and 11. No ticket routes.

Phase 3B, tickets and comments (`6b210b6fd7eb80308e130d26`):
> Phase 3B: implement tickets and comments per docs/SPEC.md 4.2, 4.6, 4.7, 4.8, 8.2, 8.5 — routes -> controllers -> services, express-validator validators, auth + requireRole; role-scoped access in service layer (customer 404 for others' tickets, agent only assigned, admin all); services/sla.service.js (calculateDeadlines, getSlaState, priority-change recalculation policy); services/ticketStatus.service.js single transition table; POST/GET list/GET one/PATCH/DELETE /tickets, GET /tickets/:id/activity, POST/GET /tickets/:id/comments; activity logs for every change. No assignment/classification/agent/analytics endpoints. Same branch phase-3-api.

**What Code0 suggested / plan:**
- **Auth (3A):**
  - Every response uses one shape, `{ success, data, message }`. Errors go through `ApiError` with `errors: [{ field, message }]`. Mongoose validation errors map to 400 and duplicate keys to 409.
  - Register only reads `name`, `email` and `password`, so a `role` in the body can never reach the model.
  - A wrong password and an unknown email return the same 401 message.
  - The JWT holds `{ sub, role }`, is HS256-only and lasts 1 day. `authenticate` reloads the user on every request, so a deactivated account is blocked straight away.
  - Register and login share a budget of 10 requests per 15 minutes. Logout is stateless: the frontend deletes the token.
- **Tickets (3B):**
  - Every access rule goes through `findAccessibleTicket()` in the service layer. A customer or agent gets 404 for a ticket outside their scope, so it can't be told apart from a missing one.
  - One `TRANSITIONS` table is the only source of status rules. An invalid change gets a 400 that lists the allowed next statuses.
  - SLA deadlines come from the active SLAConfiguration, with built-in defaults as a fallback. Overdue flags are computed, never stored.
  - Updates are conditional writes, so a concurrent change gets a 409.
  - INTERNAL comments and their activity entries are filtered out for customers in the database query itself. Only a PUBLIC staff reply sets `firstResponseAt`.

**What I accepted / changed and why:** I accepted both plans. Code0 asked me 5 questions, and its plans record my answers:
- **Verification (3A):** a committed `verify-auth.mjs` built like `verify:models`, so the auth checks can be rerun later.
- **Admin-created tickets (3B):** an admin must send a `customerId` for an active customer. A customer who sends one gets a 400.
- **No SLA configuration for a priority (3B):** fall back to the spec defaults (CRITICAL 15m/4h, HIGH 1h/1d, MEDIUM 4h/3d, LOW 24h/7d).
- **An agent requesting a ticket not assigned to them (3B):** 404, the same as customers, so there's one "not found or not yours" path.
- **Reopening (3B):** the customer can reopen within 7 days of `resolvedAt`, an admin at any time, an agent never.

**How I verified it:**
- **Code0's scripts**, rerun on 2026-12-16 at commit `50703c6`:
  - `verify:tickets`: 111 passed, 0 failed
  - `verify:auth`: 40 passed, 0 failed
  - `verify:models`: 48 passed, 0 failed
- **My own manual checks against `npm run dev` on Atlas (2026-12-15):**
  - **Auth (9 checks, all as expected):**
    - Register returns 201 as CUSTOMER, even with `"role":"ADMIN"` in the body.
    - A duplicate email gets 409, and the weak password `abc` gets 400 with a `password` field error.
    - Login returns a token. A wrong password and an unknown email both get 401 with the same message.
    - `/auth/me` gets 401 with no token or a broken token, and returns the user with no password when the token is valid.
    - The 11th quick login attempt gets 429.
  - **Tickets (10 checks, all as expected):**
    - customer1 created TKT-1011 with both deadlines set.
    - customer1 got 404 on customer2's ticket. An empty title and priority `URGENT` both got 400.
    - An agent not assigned to the ticket got 404.
    - ASSIGNED → RESOLVED got 400 "Allowed next statuses: IN_PROGRESS". ASSIGNED → IN_PROGRESS → RESOLVED → CLOSED all worked.
    - The ticket's customer didn't see the INTERNAL note. The INTERNAL note left `firstResponseAt` null, and the first PUBLIC reply set it.
    - Deleting an assigned ticket was refused with 400.
    - `?status=OPEN&priority=HIGH&q=payment` returned only the matching ticket.

**Problems found and fixed:**
- **Security review:** the 3B commit includes Code0's security review. Its open findings, no limit on ticket creation and no check on `JWT_SECRET` strength, were fixed in the Activity 5 follow-up.
- **Rate limit while testing:** in manual testing, register and login share one budget of 10 per 15 minutes, so the 429 can come earlier than the "11th attempt" when other auth calls come first. This is intended. The server is restarted, which resets the in-memory limiter, before running the 429 check.

**Commit:** `eadcad0` Phase 3A: JWT auth, role middleware, rate limiting, verify:auth; `50703c6` verify-tickets script, run verification, security review ([PR #4](https://github.com/ranjith-005/resolveiq/pull/4))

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
**Date/time:** 2026-12-15, 20:02–20:18
**Prompt I gave Code0:** (as Code0 recorded it in `.code0/tasks/6b214f2ed7eb80308e131f90.md`)
> Follow-up on phase-4-intelligence, plan first: 1) rate limit POST /tickets and POST /tickets/classify-preview per logged-in user (key by user id), e.g. 20 requests / 15 min, same 429 format as auth; 2) refuse to start if JWT_SECRET is shorter than 32 characters (config/env.js); 3) add checks for both to the verify scripts, all four scripts must pass.

**What Code0 suggested / plan:** (plan `6b214f2ed7eb80308e131f90`)
- **Why:** the Phase 3 and Phase 4 security reviews had flagged two gaps. Anyone could create tickets or call classify-preview without limit, and nothing checked how strong `JWT_SECRET` was.
- **Per-user rate limits:**
  - A `perUserLimiter` keyed by user ID, not IP. It sits after `authenticate` and `requireRole`, so a 403 doesn't count against anyone's budget.
  - Both limiters reuse the auth limiter's 429 JSON response.
- **`JWT_SECRET` check:** `config/env.js` exits on startup if the secret is shorter than 32 characters, after trimming. The message includes a command to generate a new secret and never prints the secret itself.
- **New checks:**
  - **`verify-auth`:** 31 characters is rejected, exactly 32 is accepted, and padding with spaces doesn't get round the check.
  - **`verify-tickets`:** the 21st create gets 429, a second customer on the same IP is unaffected, and an admin isn't limited.
  - **`verify-intelligence`:** the 61st preview gets 429, and previews don't use up the creation budget.

**What I accepted / changed and why:** I left three decisions to Code0 ("you decide") and accepted its choices:
- **20 creates, but 60 previews per 15 minutes, counted separately:** the form calls preview while the customer types, so previews shouldn't use up the creation budget.
- **Admins exempt:** they are trusted staff who may enter tickets in bulk for customers.
- **If my local `JWT_SECRET` was too short:** Code0 would stop and tell me rather than read or change `.env`.

**How I verified it:** All four scripts, rerun on 2026-12-16 at commit `c98634f` against the throwaway `resolveiq_verify` database:
- `verify:auth`: 44 passed, 0 failed (40 before this change)
- `verify:tickets`: 116 passed, 0 failed
- `verify:intelligence`: 85 passed, 0 failed
- `verify:models`: 48 passed, 0 failed

**Problems found and fixed:**
- No limit on ticket creation or classify-preview, so one customer could flood the queue or probe the classifier. Fixed with the per-user limits.
- A weak `JWT_SECRET` would make tokens easier to forge. The server now refuses to start with one.

After this, the Code0 usage limit was reached. The Jest + Supertest suite and the later testing were done with Claude Code. See "Work done without Code0 (Claude Code)" below.

**Commit:** `969fce8` Refuse to start with a JWT_SECRET under 32 characters; `c98634f` Run all four verify scripts ([PR #6](https://github.com/ranjith-005/resolveiq/pull/6))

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
