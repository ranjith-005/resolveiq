# ResolveIQ API reference

Base URL: `{API}/api/v1` (local: `http://localhost:5000/api/v1`).
All endpoints except register, login and health need `Authorization: Bearer <token>`.

Success: `{ "success": true, "data": ..., "message"?: "..." }`
Error: `{ "success": false, "message": "...", "errors"?: [{ "field", "message" }] }`

Common status codes: 400 validation / bad transition, 401 missing/invalid/expired token or deleted user, 403 wrong role or deactivated account, 404 not found **or outside your scope**, 409 duplicate email / concurrent change, 413 body over 100 kb, 429 rate limited.

Enums: roles `CUSTOMER AGENT ADMIN`; categories `PAYMENT TECHNICAL ACCOUNT DELIVERY REFUND GENERAL`; priorities `CRITICAL HIGH MEDIUM LOW`; statuses `OPEN ASSIGNED IN_PROGRESS WAITING_FOR_CUSTOMER RESOLVED CLOSED`; availability `AVAILABLE BUSY OFFLINE`; comment visibility `PUBLIC INTERNAL`.

## Auth `/auth`

| Method | Path | Who | Body / notes |
|---|---|---|---|
| POST | `/auth/register` | public | `{ name, email, password }` → 201 `{ token, user }`. Always a CUSTOMER. Password 8+ chars, a letter and a number, max 72 bytes. 10 req / 15 min per IP (shared with login). |
| POST | `/auth/login` | public | `{ email, password }` → `{ token, user }`. Token lasts 1 day. |
| GET | `/auth/me` | any | `{ user }` |
| PATCH | `/auth/me` | any | `{ name?, currentPassword?, newPassword? }`. role/email/isActive → 400. Wrong current password → 400. |
| POST | `/auth/logout` | any | Stateless; the client deletes its token. |

## Tickets `/tickets`

| Method | Path | Who | Notes |
|---|---|---|---|
| POST | `/tickets` | CUSTOMER, ADMIN | `{ title, description, category? }`; admin also sends `customerId` (required) and may send `priority`. Classified, prioritised and auto-assigned. Customers: 20 / 15 min. |
| POST | `/tickets/classify-preview` | CUSTOMER, ADMIN | `{ title, description }`. Customer gets `{ suggestedCategory, confidence, lowConfidence }`; admin also gets `suggestedPriority, priorityReason, matchedRules, matchedConditions`. Saves nothing. Customers: 60 / 15 min. |
| GET | `/tickets` | any | Scoped: customer = own, agent = assigned, admin = all. Query `status, category, priority, q (text search), overdue=true, needsAttention=true (staff only), sort (createdAt, -createdAt, firstResponseDeadline), page, limit≤50` → `{ items, page, limit, total }` |
| GET | `/tickets/:id` | scoped | `:id` = Mongo id or `TKT-1001`. Customer/agent populated with `{ _id, name, email }`, plus `allowedStatuses` (what this user may move it to now) and `sla: { isFirstResponseOverdue, isResolutionOverdue }`. |
| PATCH | `/tickets/:id` | scoped | Customer: `title, description` (OPEN only), `status` (close / reopen). Agent & admin: `status, priority, category`. Disallowed fields → 400. Invalid transition → 400 listing allowed statuses. |
| DELETE | `/tickets/:id` | CUSTOMER (own OPEN unassigned), ADMIN | |
| GET | `/tickets/:id/activity` | scoped | Ticket history. Customers don't see internal notes, triage flags or assignment reasons. |
| POST | `/tickets/:id/comments` | scoped | `{ message, visibility? }`. Customers PUBLIC only. First public staff comment sets `firstResponseAt`. Customer reply on WAITING_FOR_CUSTOMER moves it to IN_PROGRESS. Not on CLOSED tickets. |
| GET | `/tickets/:id/comments` | scoped | Customers never receive INTERNAL notes. |
| POST | `/tickets/:id/recommend-assignment` | ADMIN | Suggested agent + candidates, ticket unchanged. |
| POST | `/tickets/:id/assign` | ADMIN | `{ agentId? }`. No body = use the recommendation. Inactive/OFFLINE/non-agent → 400. Concurrent assign → 409. |

Ticket fields: `ticketId, title, description, category, suggestedCategory*, priority, suggestedPriority*, status, customerId, assignedAgentId, firstResponseAt, firstResponseDeadline, resolutionDeadline, resolvedAt, needsAttention*, createdAt, updatedAt, sla`. (*staff only.)

Status flow: OPEN → ASSIGNED (assignment) → IN_PROGRESS ⇄ WAITING_FOR_CUSTOMER → RESOLVED → CLOSED. Admin may close an OPEN ticket. Customers may reopen a RESOLVED ticket within 7 days, admins any time.

## Agents `/agents`

| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/agents` | ADMIN | Query `category, availability, isActive`. Each agent has `activeWorkload`. |
| POST | `/agents` | ADMIN | `{ name, email, password, supportedCategories[], availabilityStatus? }` → 201 |
| PATCH | `/agents/:id` | ADMIN | `{ name?, supportedCategories? }` |
| GET | `/agents/me/tickets` | AGENT | Same query and shape as `GET /tickets`. |
| GET | `/agents/:id/workload` | ADMIN, the agent themselves | `{ agent, active, byStatus, overdue, needsAttention, resolvedLast7Days, totalAssigned, avgFirstResponseMinutes, avgResolutionMinutes }` |
| PATCH | `/agents/:id/availability` | ADMIN, the agent themselves | `{ availabilityStatus }`. OFFLINE/BUSY agents get no new auto-assignments; current tickets stay. |

## Users `/users` (ADMIN)

| Method | Path | Notes |
|---|---|---|
| GET | `/users` | Query `role, q (name/email), isActive, page, limit≤100` → `{ items, page, limit, total }` |
| PATCH | `/users/:id/status` | `{ isActive }`. Can't deactivate yourself. Deactivating an agent flags their active tickets `needsAttention`. → `{ user, flaggedTickets }` |

## SLA configuration `/sla-configurations` (ADMIN)

| Method | Path | Notes |
|---|---|---|
| GET | `/sla-configurations` | 4 rows `{ priority, firstResponseMinutes, resolutionMinutes, source: database/default, updatedAt }` |
| PUT | `/sla-configurations/:priority` | `{ firstResponseMinutes 1–10080, resolutionMinutes 1–129600, ≥ firstResponse }`. Applies to new tickets only. |

## Analytics `/analytics` (ADMIN = all tickets, AGENT = own tickets, CUSTOMER = 403)

Optional `?from=&to=` (ISO dates, filter on createdAt; a date-only `to` includes that day).

| Path | Data |
|---|---|
| `/analytics/overview` | `{ total, open, inProgress, resolved, closed, active, overdue, needsAttention, avgFirstResponseMinutes, avgResolutionMinutes, byStatus }` |
| `/analytics/tickets-by-category` | `[{ category, count }]`, all 6 categories |
| `/analytics/tickets-by-priority` | `[{ priority, count }]`, all 4 priorities |
| `/analytics/agent-performance` | `[{ agent, assigned, active, resolved, overdue, avgFirstResponseMinutes, avgResolutionMinutes, firstResponseSlaMetPercent, resolutionSlaMetPercent }]` |
| `/analytics/sla-performance` | `{ overall: { firstResponse, resolution }, byPriority: [...] }`, each `{ met, breached, pending, metPercent }` |

Metric definitions are in the comment at the top of `server/src/services/analytics.service.js`.

## Health

`GET /health` → `{ status, db }`
