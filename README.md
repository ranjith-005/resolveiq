# ResolveIQ

**Intelligent Customer Support & Ticket Management System** built with the MERN stack (MongoDB, Express, React, Node.js).

## The problem

Small and mid-size online stores run support with a handful of agents. Complaints arrive all day: "money deducted but order not confirmed", "parcel not delivered", "can't log in", "what are your opening hours?". Someone has to read every one and decide how urgent it is and who should handle it. In practice:

- urgent money problems get buried behind routine questions;
- tickets land on agents who are overloaded, busy or offline, or on nobody at all;
- nobody tracks response deadlines until the customer complains again;
- agents ask customers for order details the store already has;
- managers can't see which issues are growing or whether deadlines are being met.

## The solution

ResolveIQ removes the manual triage. Every ticket, whether it comes from the web form, from an email, or is opened by the system itself when an order goes wrong, goes through the same pipeline:

1. **Classified** into one of six categories, with a confidence score (unclear tickets are flagged for a person instead of guessed).
2. **Prioritised** by urgency rules, with the reason stored ("Payment was taken but the order failed").
3. **Assigned** to the available agent who supports that category and has the lightest workload.
4. **Tracked** against first-response and resolution deadlines set by the priority.
5. **Linked to the customer's order**, so the agent sees payment and delivery status without asking.

Agents work their queue with public replies and internal notes; administrators manage the team, SLA targets and analytics.

The app runs locally (see [Running locally](#running-locally)); no hosted demo is provided.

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
| ![Ticket list with Email and Proactive channel badges](docs/screenshots/14-admin-tickets-channels.png) | ![Ticket opened automatically after a failed payment, with the order panel](docs/screenshots/15-proactive-payment-ticket.png) |
| Tickets from the web form, email and proactive outreach | Proactive ticket opened when a payment failed, with the order |
| ![Order panel with courier tracking timeline](docs/screenshots/16-order-tracking-timeline.png) | ![Analytics including tickets by channel](docs/screenshots/17-analytics-by-channel.png) |
| Order panel: payment, courier and tracking | Analytics: category, priority and channel |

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
- **Deployment:** configured for Vercel (frontend, `client/vercel.json`) and Render (API, `render.yaml`) with MongoDB Atlas; not hosted at the moment, see [Deployment](#deployment)

## Architecture

```mermaid
flowchart LR
  subgraph Sources["Where tickets come from"]
    UI["React SPA<br/>customer · agent · admin"]
    MAIL["Email provider<br/>(via adapter)"]
    OMS["Order system / courier"]
  end
  subgraph API["Express 5 API  /api/v1"]
    MW["auth (JWT) · role gate ·<br/>validation · rate limits"]
    SVC["services<br/>tickets · SLA · assignment ·<br/>comments · analytics · orders"]
    INT["intelligence/rules.js<br/>classification · priority · outreach rules"]
  end
  DB[("MongoDB<br/>users · tickets · comments ·<br/>activity logs · orders · SLA config")]
  UI -- "JSON + Bearer JWT" --> MW
  MAIL -- "POST /inbound/email<br/>X-Inbound-Secret" --> MW
  OMS -- "POST /inbound/order-events<br/>X-Inbound-Secret" --> MW
  MW --> SVC
  SVC --> INT
  SVC -- Mongoose --> DB
```

- **Three tiers.** The React single-page app talks only to the REST API; the API is the only part that touches MongoDB. The API is stateless (signed JWT), so any instance can serve any request.
- **Layered backend.** `routes` (URL + role gate) → `validators` (only validated fields pass) → `controllers` (thin HTTP layer) → `services` (all business rules and access scoping) → `models` (Mongoose schemas and indexes). One error handler gives every error the same JSON shape.
- **One ticket pipeline.** The web form, inbound email and proactive outreach all call the same `openTicket()` service: classify → prioritise → set SLA deadlines → log → auto-assign. A ticket is treated the same wherever it came from.
- **Rules as data.** Classification weights, priority rules and outreach triggers live in one file, `server/src/intelligence/rules.js`, behind a classifier interface that an ML/LLM model could replace.
- **Single sources of truth.** Ticket status changes go through one transition table (`ticketStatus.service.js`); who can see which ticket is decided in one place (`ticketAccess.service.js`); SLA breach is computed when read, never stored.

More diagrams (backend layers, ticket creation sequence, lifecycle, data model, channel flow) are in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Repository layout

```
resolveiq/
├── client/            React + Vite frontend
├── server/
│   ├── src/
│   │   ├── config/        env validation, database connection
│   │   ├── controllers/   HTTP layer (thin)
│   │   ├── intelligence/  classification, priority & proactive-outreach rules (data, not code)
│   │   ├── middleware/    auth, roles, validation, rate limits, errors
│   │   ├── models/        User, Ticket, Order, Comment, ActivityLog, SLAConfiguration, Counter
│   │   ├── routes/        /api/v1 routers (incl. /orders and /inbound)
│   │   ├── services/      business logic (tickets, SLA, assignment, analytics, inbound email, orders, outreach, ...)
│   │   ├── seed/          demo data
│   │   ├── tests/         Jest + Supertest suites
│   │   └── validators/    express-validator rules
│   └── scripts/       verify-*.mjs end-to-end checks, simulate-email / simulate-order-event demo scripts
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

The project is set up for Vercel + Render + Atlas but is not hosted at the moment. To deploy it:

1. **MongoDB Atlas:** Network Access → allow `0.0.0.0/0` (Render has no fixed IP on the free plan). Use a separate database name for production, for example `.../resolveiq_prod?retryWrites=true&w=majority`. Never point production at the database `npm run seed` resets.
2. **Render (API):** New → Blueprint → this repository (uses `render.yaml`). Enter `MONGODB_URI`, a new `JWT_SECRET` (`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`) and `CLIENT_URL` (the Vercel URL, no trailing slash). `NODE_ENV` must be exactly `production`.
3. **Demo data (optional):** the seed script refuses to run with `NODE_ENV=production`, so it can never wipe a live database by accident (and Render's free plan has no shell). Run it from your own machine instead, pointing only `MONGODB_URI` at the production database; the rest comes from your local `server/.env`, which has `NODE_ENV=development`. This **replaces everything** in that database with the demo data:
   ```powershell
   cd server
   $env:MONGODB_URI = "<production connection string>"; npm run seed; Remove-Item Env:MONGODB_URI
   ```
4. **Vercel (frontend):** import the repository, Root Directory `client`, framework Vite, env `VITE_API_URL` = the Render URL (no `/api/v1`, no trailing slash). Vite builds this value into the app, so **redeploy after setting or changing it**. `client/vercel.json` rewrites all routes to `index.html` for client-side routing.
5. Update `CLIENT_URL` on Render if the Vercel URL changes, then redeploy.
6. Optional, for email intake and order events: set `INBOUND_SECRET` on Render, and point your email provider's inbound webhook and your order system at `https://<render-url>/api/v1/inbound/email` and `/api/v1/inbound/order-events` with header `X-Inbound-Secret`. Providers post their own payload format and usually can't add a custom header, so in practice a small relay maps the provider's fields to `{ from, subject, text }` and adds the header (verifying the provider's webhook signature).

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
- Keyword rules miss typos and unlisted phrasing: "order did nit reach" matches nothing, so the ticket falls back to GENERAL / LOW and is flagged for an admin. The linked order (e.g. a failed payment) is not yet used as classification evidence.
- `POST /auth/register` returns 409 for an existing email, which reveals that the email is registered (the spec requires it; the rate limit slows enumeration).
- Rate limits use in-memory stores: per instance, reset on restart.
- No file attachments, email notifications or real-time updates (listed as future enhancements in the spec). Proactive outreach opens the ticket in the customer's portal; it does not send the customer an email or SMS.
- Email intake is plain text only (no HTML parsing or attachments), and the endpoint is not wired to a real email provider in this repository; `npm run simulate:email` stands in for one. Sender addresses are trusted as given, so production would also need the provider's SPF/DKIM verdict checked.
- Orders are a support-side copy pushed in by order events; there is no sync from a real store, and only payment/delivery status changes are accepted.
- SLA deadlines use calendar time, not business hours.

## AI-assisted development (Code0)

I used the Code0 VS Code extension for the first five phases. Every prompt asked Code0 to **read the spec section, propose a plan and wait for my approval** before writing code. I answered its design questions, reviewed the plan, and had each phase end with a committed verification script that runs against a throwaway database, plus a security review. Full prompts, Code0's plans, my decisions and results are in [`CODE0_LOG.md`](CODE0_LOG.md); Code0's own task records are in `.code0/tasks/`.

| # | Task | How Code0 helped | What I verified myself | Outcome |
|---|---|---|---|---|
| 1 | **Backend architecture** | Planned the Express structure: app/server split, startup env validation, central error handler, health check. | `npm run dev` connected to Atlas, `/api/v1/health` returned `db: connected`, unknown routes returned the JSON 404. | Scaffold merged ([PR #1](https://github.com/ranjith-005/resolveiq/pull/1)). |
| 2 | **Database schema** | Designed the Mongoose models, an atomic counter for `TKT-1001` IDs and an idempotent seed. When it couldn't run its checks outside the repo, I had it commit `verify-models.mjs` against a separate database. | `verify:models` 48/0, including 20 concurrent creates getting distinct ticket IDs. Found that its commit missed the npm script and fixed it. | Models + seed ([PR #2](https://github.com/ranjith-005/resolveiq/pull/2), [PR #3](https://github.com/ranjith-005/resolveiq/pull/3)). |
| 3 | **API development** | Built JWT auth, role-scoped ticket and comment APIs, one status-transition table and the SLA service. It asked 5 design questions (404 vs 403 for other people's tickets, reopen window, SLA fallback, ...) which I decided. | `verify:auth` and `verify:tickets` passed, plus 19 manual API checks of my own (role escalation blocked, internal notes hidden from customers, invalid transitions rejected). | Auth + tickets API ([PR #4](https://github.com/ranjith-005/resolveiq/pull/4)). |
| 4 | **Intelligent assignment** | Proposed the weighted keyword classifier, priority rules and the assignment score. Its security review found customers could raise their own priority through ticket wording. | `verify:intelligence` 80/0 with the other scripts still passing; the priority-gaming issue was fixed (category-only preview, CRITICAL flagged for an admin) and the remaining limitation documented. | Classification, priority, assignment ([PR #5](https://github.com/ranjith-005/resolveiq/pull/5)). |
| 5 | **Debugging and testing** | Closed the gaps earlier security reviews had flagged: per-user rate limits on ticket creation and preview, and refusing to start with a weak `JWT_SECRET`, with new checks in the verify scripts. | All four verify scripts: 44 / 116 / 85 / 48 passed. | Hardening merged ([PR #6](https://github.com/ranjith-005/resolveiq/pull/6)). |

**What Code0 did not do.** Code0's usage limit was reached after Activity 5. The rest (agent/admin/analytics APIs, the React frontend, the Jest suite, email intake, orders and proactive outreach) was built with Claude Code and is logged separately at the end of `CODE0_LOG.md`; none of it is claimed as Code0 output. I reviewed and tested that work the same way: automated tests, the verify scripts, and walking through each workflow in the browser.
