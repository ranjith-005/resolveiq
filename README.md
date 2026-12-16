# ResolveIQ

**Intelligent Customer Support & Ticket Management System** built with the MERN stack (MongoDB, Express, React, Node.js).

Customers raise complaints, the system classifies them, recommends a priority, assigns the best available agent and tracks SLA deadlines. Agents work their queue, and administrators manage the team and watch the analytics.

> Live demo: _add the Vercel URL here_ · API: _add the Render URL here_

---

## Screenshots

| | |
|---|---|
| ![Customer creates a ticket with a live category suggestion](docs/screenshots/03-create-ticket-preview.png) | ![Admin dashboard](docs/screenshots/05-admin-dashboard.png) |
| Customer: live classification while typing | Admin dashboard |
| ![Assignment recommendation with candidate scores](docs/screenshots/07-admin-ticket-recommendation.png) | ![Analytics](docs/screenshots/08-admin-analytics.png) |
| Admin: agent recommendation and reassignment | Analytics: SLA and agent performance |
| ![Agent view with public reply and internal note](docs/screenshots/12-agent-ticket-internal-note.png) | ![Customer view of the same ticket](docs/screenshots/13-customer-sees-reply-not-note.png) |
| Agent: public reply + internal note | Customer: same ticket, internal note not shown |

More in [`docs/screenshots/`](docs/screenshots/).

## Features

| Area | What it does |
|---|---|
| Authentication | JWT login/registration, bcrypt hashing, role-based access (CUSTOMER, AGENT, ADMIN). The role is re-read from the database on every request, so a deactivated account is locked out immediately. Login/register rate-limited. |
| Tickets | `TKT-1001`-style IDs, full lifecycle (OPEN → ASSIGNED → IN_PROGRESS ⇄ WAITING_FOR_CUSTOMER → RESOLVED → CLOSED, plus reopen within 7 days), search, filters, pagination, activity history. |
| Classification | Rule-based keyword classifier with weighted rules in `server/src/intelligence/rules.js`; returns category, confidence and matched rules. Low-confidence results fall back to GENERAL and are flagged. It sits behind a classifier interface so an ML/LLM model can replace it. |
| Priority | Urgency rules (service down → CRITICAL, payment deducted but order failed → HIGH, account access → HIGH, information request → LOW, …). Suggested and final priority are stored separately. |
| Assignment | Deterministic scoring: `10 (supports category) + 2 (specialist) − 3 × active tickets`. Ties are broken by lower workload, then older account, then id. Only active, AVAILABLE agents are eligible. If none qualifies, the ticket stays unassigned and is flagged for an admin. Admins can ask for a recommendation or override it. |
| SLA | First-response and resolution deadlines from configurable targets. Breach is computed at read time, never stored. The first public staff reply counts as the first response. |
| Comments | Public replies and internal notes; customers never receive internal notes. |
| Email-to-ticket | `POST /api/v1/inbound/email` takes emails as normalised JSON `{ from, subject, text }`. Each provider (SendGrid Inbound Parse, Mailgun Routes, Postmark Inbound) posts its own format, so a real setup needs a small adapter that maps its fields to these three. A registered customer's email becomes a ticket (`channel: EMAIL`) through the same classification, priority, SLA and assignment as the web form; `[TKT-1234]` in the subject threads the email onto that ticket as the customer's reply. Unknown senders are rejected. |
| Orders in tickets | Each ticket can be linked to one of the customer's orders (picked on the form, or detected from `ORD-1234` in an email). The ticket page shows amount, payment status and reference, courier and the tracking timeline, so agents don't have to ask. |
| Proactive outreach | When the order system reports that an order became DELAYED, DELIVERY_FAILED or its payment FAILED (`POST /api/v1/inbound/order-events`), ResolveIQ opens a ticket for the customer itself (`channel: SYSTEM`), routed to the right agent, before the customer has to complain. One ticket per order problem. |
| Analytics | Overview, tickets by category/priority/channel, SLA met/breached/pending, agent performance — MongoDB aggregation, scoped by role. |
| Admin | Agent and customer management, activation/deactivation, SLA configuration, ticket assignment. |

## Tech stack

- **Backend:** Node.js 20+, Express 5, Mongoose 9, jsonwebtoken, bcrypt, express-validator, express-rate-limit, helmet, cors
- **Frontend:** React 19, Vite, Tailwind CSS 4, React Router, axios, Recharts
- **Database:** MongoDB Atlas
- **Testing:** Jest + Supertest (API), Vitest + React Testing Library (UI), standalone verify scripts
- **Deployment:** Vercel (frontend), Render (backend), MongoDB Atlas

## Repository layout

```
resolveiq/
├── client/            React + Vite frontend
├── server/
│   ├── src/
│   │   ├── config/        env validation, database connection
│   │   ├── controllers/   HTTP layer (thin)
│   │   ├── intelligence/  classification & priority rules (data, not code)
│   │   ├── middleware/    auth, roles, validation, rate limits, errors
│   │   ├── models/        User, Ticket, Comment, ActivityLog, SLAConfiguration, Counter
│   │   ├── routes/        /api/v1 routers
│   │   ├── services/      business logic (tickets, SLA, assignment, analytics, ...)
│   │   ├── seed/          demo data
│   │   ├── tests/         Jest + Supertest suites
│   │   └── validators/    express-validator rules
│   └── scripts/       verify-*.mjs end-to-end checks
├── docs/
│   ├── SPEC.md        the assessment specification
│   ├── API.md         API reference
│   ├── ARCHITECTURE.md diagrams and design
│   └── screenshots/
├── CODE0_LOG.md       record of AI-assisted development
└── render.yaml        Render blueprint for the API
```

## Running locally

Prerequisites: Node.js 20+ and a MongoDB connection string (a free MongoDB Atlas cluster works).

```bash
# 1. Backend
cd server
cp .env.example .env        # fill in MONGODB_URI and a JWT_SECRET of 32+ characters
npm install
npm run seed                # demo users, SLA targets and 10 sample tickets (wipes the dev database)
npm run dev                 # http://localhost:5000/api/v1/health

# 2. Frontend (new terminal)
cd client
cp .env.example .env        # VITE_API_URL=http://localhost:5000
npm install
npm run dev                 # http://localhost:5173
```

### Demo accounts (after `npm run seed`)

| Role | Email | Password |
|---|---|---|
| Admin | admin@resolveiq.test | Admin@123 |
| Agent (Payment, Refund) | agent.payments@resolveiq.test | Agent@123 |
| Agent (Technical, Account) | agent.tech@resolveiq.test | Agent@123 |
| Agent (General, Account, Payment) — BUSY | agent.general@resolveiq.test | Agent@123 |
| Agent (Delivery, Refund) — OFFLINE | agent.delivery@resolveiq.test | Agent@123 |
| Customer | customer1@resolveiq.test | Customer@123 |
| Customer | customer2@resolveiq.test | Customer@123 |

## Environment variables

| Where | Variable | Purpose |
|---|---|---|
| server | `PORT` | API port (Render sets it automatically) |
| server | `MONGODB_URI` | MongoDB connection string, including the database name |
| server | `JWT_SECRET` | Token signing secret, at least 32 characters (the server refuses to start otherwise) |
| server | `CLIENT_URL` | Frontend origin allowed by CORS |
| server | `NODE_ENV` | `development` / `production` (production enables `trust proxy` and hides error details) |
| server | `INBOUND_SECRET` | Optional. Shared secret (32+ characters) for `/api/v1/inbound/*`; unset switches those endpoints off |
| client | `VITE_API_URL` | Base URL of the API, without `/api/v1` |

Secrets live only in `.env` files (git-ignored) and in the hosting dashboards.

## Testing

```bash
cd server
npm test                     # Jest + Supertest: auth, tickets, intelligence, SLA, channels/orders/outreach, full workflow (SPEC 12)
npm run verify:models        # schema rules, ticket ID counter
npm run verify:auth          # registration, login, JWT edge cases, rate limit
npm run verify:tickets       # CRUD, scoping, transitions, comments, SLA, concurrency
npm run verify:intelligence  # classification, priority, assignment, assign/recommend endpoints
npm run verify:phase5        # agents, users, SLA config, profile, analytics (hand-calculated dataset)

cd ../client
npm test                     # Vitest + React Testing Library
```

The Jest suite and the verify scripts only use throwaway databases (`resolveiq_test`, `resolveiq_verify`) on the configured cluster and drop them when they finish. Dev data is never touched.

A Postman collection is in `docs/postman/` (if exported).

## API

Full reference: [`docs/API.md`](docs/API.md). Architecture, data model and flow diagrams: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md). Summary:

- `POST /api/v1/auth/register`, `POST /auth/login`, `GET/PATCH /auth/me`, `POST /auth/logout`
- `GET/POST /tickets`, `GET/PATCH/DELETE /tickets/:id`, `GET /tickets/:id/activity`, `GET/POST /tickets/:id/comments`
- `POST /tickets/classify-preview`, `POST /tickets/:id/recommend-assignment`, `POST /tickets/:id/assign`
- `GET/POST /agents`, `PATCH /agents/:id`, `GET /agents/me/tickets`, `GET /agents/:id/workload`, `PATCH /agents/:id/availability`
- `GET /users`, `PATCH /users/:id/status`, `GET /sla-configurations`, `PUT /sla-configurations/:priority`
- `GET /analytics/overview | tickets-by-category | tickets-by-priority | tickets-by-channel | agent-performance | sla-performance`
- `GET /orders`
- `POST /inbound/email`, `POST /inbound/order-events` (other systems; `X-Inbound-Secret` header)

### Trying email intake and proactive outreach locally

With the API running and `INBOUND_SECRET` set in `server/.env`:

```bash
cd server
# An email from a customer becomes a ticket (order ORD-5003 is linked automatically)
npm run simulate:email -- --from customer1@resolveiq.test --subject "Shoes not arrived" --text "Order ORD-5003 was due today"
# A reply threads onto the ticket instead
npm run simulate:email -- --from customer1@resolveiq.test --subject "Re: [TKT-1001] Payment" --text "Any update on the reversal?"
# The courier reports a problem: ResolveIQ opens a ticket for the customer itself
npm run simulate:order -- ORD-5005 --delivery DELIVERY_FAILED --note "Customer not reachable" --location Chennai
npm run simulate:order -- ORD-5006 --payment FAILED
```

The seed leaves ORD-5003, ORD-5005 and ORD-5006 without tickets for this. (If you send the email about ORD-5003 first, a later DELAYED event for it is skipped, because the order already has an open ticket.)

## Deployment

1. **MongoDB Atlas:** Network Access → allow `0.0.0.0/0` (Render has no fixed IP on the free plan). Use a separate database name for production, for example `.../resolveiq_prod?retryWrites=true&w=majority`. Never point production at the database `npm run seed` resets.
2. **Render (API):** New → Blueprint → this repository (uses `render.yaml`). Enter `MONGODB_URI`, a new `JWT_SECRET` (`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`) and `CLIENT_URL` (the Vercel URL, no trailing slash). `NODE_ENV` must be exactly `production`. To create demo data in production, run `npm run seed` once from the Render shell.
3. **Vercel (frontend):** import the repository, Root Directory `client`, framework Vite, env `VITE_API_URL` = the Render URL. `client/vercel.json` rewrites all routes to `index.html` for client-side routing.
4. Update `CLIENT_URL` on Render if the Vercel URL changes, then redeploy.
5. Optional, for email intake and order events: set `INBOUND_SECRET` on Render, and point your email provider's inbound webhook and your order system at `https://<render-url>/api/v1/inbound/email` and `/api/v1/inbound/order-events` with header `X-Inbound-Secret`. Providers post their own payload format and usually can't add a custom header, so in practice a small relay maps the provider's fields to `{ from, subject, text }` and adds the header (verifying the provider's webhook signature).

The free Render plan sleeps after inactivity; the first request can take about a minute.

## Design decisions

- **Breach is computed, not stored.** `sla` flags and analytics are derived from deadlines at read time, so they can never go stale and need no background job.
- **404 instead of 403 for other people's tickets.** Customers and agents can't even confirm that a ticket outside their scope exists.
- **Customers can't pick priority.** Priority decides the SLA, so it comes from the text rules (or an admin). Customer tickets that reach CRITICAL from text alone are flagged for an admin to confirm.
- **Atomic assignment.** Assignment is one conditional write. Two admins assigning at the same moment get one success and one 409.
- **Priority changes:** before the first response, deadlines are recalculated from the ticket's creation time; after it, the original deadlines stand.
- **SLA target changes apply to new tickets only.** Existing deadlines were the commitment made when the ticket came in.
- **Deactivating an agent** keeps their tickets assigned but flags them for reassignment.
- **Logout is stateless.** The client discards the JWT; deactivation still blocks a copied token on its next request.

## Known limitations

- Keyword rules can be gamed: a customer who writes "password" or "hacked" gets HIGH priority. Only CRITICAL is flagged for confirmation.
- `POST /auth/register` returns 409 for an existing email, which reveals that the email is registered (the spec requires it; the rate limit slows enumeration).
- Rate limits use in-memory stores: per instance, reset on restart.
- No file attachments, email notifications or real-time updates (listed as future enhancements in the spec). Proactive outreach opens the ticket in the customer's portal; it does not send the customer an email or SMS.
- Email intake is plain text only (no HTML parsing or attachments), and the endpoint is not wired to a real email provider in this repository; `npm run simulate:email` stands in for one. Sender addresses are trusted as given, so production would also need the provider's SPF/DKIM verdict checked.
- Orders are a support-side copy pushed in by order events; there is no sync from a real store, and only payment/delivery status changes are accepted.
- SLA deadlines use calendar time, not business hours.

## AI-assisted development

`CODE0_LOG.md` records how Code0 was used (Activities 1–5), with the real prompts, plans, changes and verification. Work done with Claude Code after the Code0 usage limit was reached is listed separately at the end of that file.
