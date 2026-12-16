# ResolveIQ architecture

## System overview

```mermaid
flowchart LR
  subgraph Browser
    UI["React SPA<br/>(Vite, Tailwind, React Router)"]
  end
  subgraph Vercel
    Static["Static build<br/>client/dist"]
  end
  subgraph Render
    API["Express 5 API<br/>/api/v1"]
  end
  subgraph Atlas["MongoDB Atlas"]
    DB[("resolveiq_prod")]
  end
  UI -- "loads" --> Static
  UI -- "JSON over HTTPS<br/>Authorization: Bearer JWT" --> API
  API -- "Mongoose" --> DB
```

This is the intended production layout (configured in `client/vercel.json` and `render.yaml`; not hosted at the moment). Locally the same pieces run as the Vite dev server, `npm run dev` for the API, and an Atlas development database. The frontend is a static single-page app. Every piece of data goes through the REST API, which is the only component that talks to MongoDB. The API is stateless: authentication is a signed JWT, so any instance can serve any request.

## Backend layers

```mermaid
flowchart TB
  R["routes/<br/>URL + role gate (requireRole)"] --> V["validators/ + validate<br/>express-validator, 400 per field"]
  V --> C["controllers/<br/>read matchedData, send { success, data }"]
  C --> S["services/<br/>business rules, access scoping, transitions"]
  S --> M["models/<br/>Mongoose schemas, indexes"]
  S --> I["intelligence/<br/>classification + priority rules (data)"]
  A["middleware/auth<br/>verify JWT, load user from DB"] --> R
  E["middleware/errorHandler<br/>ApiError, Mongoose, 11000 → JSON"]
```

| Layer | Responsibility |
|---|---|
| `middleware/auth.js` | Verifies the JWT (HS256 pinned, 1-day max age), loads the user from MongoDB on every request (so role changes and deactivation apply immediately). |
| `middleware/requireRole.js` | Coarse role gate per route. |
| `middleware/rateLimiter.js` | Login/register per IP; ticket creation and classification preview per user. |
| `validators/` | Type, enum and length checks; only validated fields reach controllers (`matchedData`). |
| `services/ticketAccess.service.js` | The scoping rule: customer = own tickets, agent = assigned tickets, admin = all. Out-of-scope tickets return 404. |
| `services/ticketStatus.service.js` | The single transition table for ticket statuses. |
| `services/classification.service.js`, `priority.service.js` | Rule-based intelligence behind a swappable classifier interface. |
| `services/assignment.service.js`, `ticketAssignment.service.js` | Agent scoring and the atomic assign/reassign write. |
| `services/sla.service.js` | Deadline calculation and the computed breach state. |
| `services/analytics.service.js` | All dashboard numbers as MongoDB aggregation pipelines. |
| `middleware/errorHandler.js` | One error shape: `{ success: false, message, errors? }`. |

## Ticket creation flow

```mermaid
sequenceDiagram
  participant C as Customer
  participant API as POST /tickets
  participant CL as Classifier
  participant P as Priority rules
  participant SLA as SLA service
  participant AS as Assignment
  participant DB as MongoDB
  C->>API: title, description, category?
  API->>CL: classify(title, description)
  CL-->>API: category, confidence, matched rules
  API->>P: recommend(text, category)
  P-->>API: priority, reason
  API->>SLA: deadlines(final priority)
  API->>DB: insert ticket (TKT id from Counter) + TICKET_CREATED log
  API->>AS: recommendAgent(category)
  alt eligible agent found
    AS-->>API: best agent (score, workload)
    API->>DB: conditional update OPEN→ASSIGNED + logs
  else none available
    API->>DB: needsAttention = true + log
  end
  API-->>C: 201 ticket (staff-only fields removed)
```

## Ticket lifecycle

```mermaid
stateDiagram-v2
  [*] --> OPEN
  OPEN --> ASSIGNED: assignment (system/admin)
  OPEN --> CLOSED: admin
  ASSIGNED --> IN_PROGRESS: agent/admin
  IN_PROGRESS --> WAITING_FOR_CUSTOMER: agent/admin
  WAITING_FOR_CUSTOMER --> IN_PROGRESS: agent/admin or customer reply
  IN_PROGRESS --> RESOLVED: agent/admin
  WAITING_FOR_CUSTOMER --> RESOLVED: agent/admin
  RESOLVED --> CLOSED: customer/agent/admin
  RESOLVED --> IN_PROGRESS: reopen (customer ≤ 7 days, admin any time)
  CLOSED --> [*]
```

A reopened ticket goes back to IN_PROGRESS if it has an agent, otherwise to OPEN.

## Data model

```mermaid
erDiagram
  USER ||--o{ TICKET : "raises (customerId)"
  USER ||--o{ TICKET : "works (assignedAgentId)"
  TICKET ||--o{ COMMENT : has
  TICKET ||--o{ ACTIVITY_LOG : has
  USER ||--o{ COMMENT : writes
  USER ||--o{ ACTIVITY_LOG : performs
  SLA_CONFIGURATION ||--o{ TICKET : "targets by priority"
  USER ||--o{ ORDER : "places (customerId)"
  ORDER |o--o{ TICKET : "is about (orderId)"
  USER {
    string name
    string email UK
    string password "bcrypt, select:false"
    enum role
    enum[] supportedCategories
    enum availabilityStatus
    bool isActive
  }
  TICKET {
    string ticketId UK "TKT-1001"
    string title
    string description
    enum category
    enum suggestedCategory
    enum priority
    enum suggestedPriority
    enum status
    date firstResponseAt
    date firstResponseDeadline
    date resolutionDeadline
    date resolvedAt
    bool needsAttention
    enum channel "WEB | EMAIL | SYSTEM"
  }
  ORDER {
    string orderNumber UK "ORD-5001"
    number totalAmount
    enum paymentMethod
    enum paymentStatus
    string paymentReference
    enum deliveryStatus
    string courier
    object[] trackingEvents
  }
  COMMENT {
    string message
    enum visibility "PUBLIC | INTERNAL"
  }
  ACTIVITY_LOG {
    enum action
    mixed previousValue
    mixed newValue
    string description
  }
  SLA_CONFIGURATION {
    enum priority UK
    int firstResponseMinutes
    int resolutionMinutes
  }
```

A `Counter` collection holds the ticket sequence; `findOneAndUpdate` with `$inc` makes ticket numbers unique under concurrency.

Indexes on tickets: `{customerId, createdAt}`, `{assignedAgentId, status}`, `{status, priority}`, `{firstResponseDeadline}`, `{orderId, status}` (proactive outreach checks for an open ticket per order) and a text index on title + description.

## Channels and proactive outreach

```mermaid
flowchart LR
  W[Web form<br/>POST /tickets] --> P
  E[Email provider<br/>POST /inbound/email] -->|registered customer| P
  E -->|"[TKT-x] in subject"| C[Customer comment<br/>on that ticket]
  O[Order system / courier<br/>POST /inbound/order-events] --> R{Order moved into<br/>DELAYED, DELIVERY_FAILED<br/>or payment FAILED?}
  R -->|yes, no open ticket<br/>for the order| P
  R -->|no| N[Order updated only]
  P["openTicket()<br/>classify, priority, SLA,<br/>log, auto-assign"] --> T[(Ticket<br/>channel WEB / EMAIL / SYSTEM)]
```

All three channels call the same `openTicket()` in `ticket.service.js`, so a ticket gets identical classification, priority, SLA and assignment wherever it came from. `/inbound/*` is authenticated with a shared secret (`X-Inbound-Secret`, compared in constant time) instead of a user JWT.

## Frontend structure

```
client/src/
├── routes/      AppRoutes, ProtectedRoute (role-based redirects)
├── context/     AuthProvider (token in localStorage, GET /auth/me on load)
├── services/    api.js (axios, unwraps { success, data }, 401 → /login)
├── layouts/     AppLayout (Sidebar + Navbar)
├── pages/       customer/, agent/, admin/, shared/ (ticket details, create ticket, lists)
├── components/  StatCard, TicketTable, badges, SearchFilterBar, ConfirmDialog, Pagination, states
├── hooks/       useApi, useAuth, useDebouncedValue, useTicketFilters
└── utils/       formatting, constants
```

The UI never decides permissions on its own. It reads `allowedStatuses` from `GET /tickets/:id` to show status buttons, and the API enforces every rule again.

## Security summary

- Passwords hashed with bcrypt (cost 10, 72-byte cap enforced).
- JWT secret must be at least 32 characters; algorithm pinned; role re-read from the database.
- helmet headers, CORS restricted to `CLIENT_URL`, 100 kb JSON body limit.
- Rate limits on login/register, ticket creation and classification preview.
- Internal notes, triage flags and assignment reasons are filtered out of customer responses in the database query itself.
- Production hides stack traces and internal error messages.
