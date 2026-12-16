// Phase 5 verification: `npm run verify:phase5`.
// Agent APIs, admin management APIs (users, agents, SLA configuration, own profile) and analytics.
// Analytics numbers are checked against a hand-built dataset whose expected values are worked out
// in the comments below. Runs ONLY against the throwaway database resolveiq_verify and drops it at
// the end, even if a check fails.
import mongoose from "mongoose";
import { env } from "../src/config/env.js";
import app from "../src/app.js";
import { User, Counter, Ticket, Comment, ActivityLog, SLAConfiguration } from "../src/models/index.js";
import { signToken } from "../src/services/authService.js";
import { recommendAgent, getWorkloads } from "../src/services/assignment.service.js";
import { ROLES, AVAILABILITY } from "../src/utils/constants.js";

const VERIFY_DB = "resolveiq_verify";
const ALL_MODELS = [User, Counter, Ticket, Comment, ActivityLog, SLAConfiguration];
const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

let passed = 0;
let failed = 0;

function report(ok, label, detail) {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${!ok && detail ? `  (${detail})` : ""}`);
}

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
async function call(method, path, token, body) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(`${baseUrl}/api/v1${path}`, {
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
  return { status: res.status, body: json, text, data: json?.data };
}

const summary = (r) => `${r.status} ${r.text.slice(0, 300)}`;
const expect = (r, status, extra = true) => ({ ok: r.status === status && Boolean(extra), detail: summary(r) });
const fieldError = (r, field) => r.status === 400 && r.body?.errors?.some((e) => e.field === field);
const same = (actual, expected) => ({
  ok: JSON.stringify(actual) === JSON.stringify(expected),
  detail: `got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`,
});
const pick = (obj, keys) => Object.fromEntries(keys.map((k) => [k, obj?.[k]]));

async function runChecks() {
  const now = Date.now();
  const at = (ms) => new Date(ms);

  // ---------- Users ----------
  const admin = await User.create({ name: "Admin", email: "admin@verify.test", password: "Admin@1234", role: ROLES.ADMIN });
  const a1 = await User.create({
    name: "Agent One", email: "a1@verify.test", password: "Agent@1234", role: ROLES.AGENT,
    supportedCategories: ["PAYMENT", "REFUND"],
  });
  const a2 = await User.create({
    name: "Agent Two", email: "a2@verify.test", password: "Agent@1234", role: ROLES.AGENT,
    supportedCategories: ["TECHNICAL"],
  });
  const cust = await User.create({ name: "Customer", email: "c1@verify.test", password: "Customer@1234" });
  const T = { admin: signToken(admin), a1: signToken(a1), a2: signToken(a2), cust: signToken(cust) };

  // ---------- Dataset (times relative to now) ----------
  // T1 PAYMENT HIGH a1 RESOLVED   created -10h, first response +30m (deadline +1h: met), resolved +5h (deadline +24h: met)
  // T2 PAYMENT HIGH a1 CLOSED     created -50h, first response +2h (deadline +1h: breached), resolved +30h (deadline +24h: breached)
  // T3 TECHNICAL MEDIUM a2 IN_PROGRESS  created -10h, first response +1h (deadline +4h: met), resolution deadline +72h: pending
  // T4 TECHNICAL CRITICAL a2 ASSIGNED   created -1h, no response, deadline +15m passed: breached + overdue; resolution +4h pending
  // T5 GENERAL LOW unassigned OPEN     created -30m, both pending, needsAttention
  // T6 REFUND LOW a1 WAITING_FOR_CUSTOMER created -10d, first response +1h (deadline +24h: met), resolution +7d passed: breached + overdue
  // T7 DELIVERY MEDIUM unassigned CLOSED created -3d, never answered: left out of SLA counts, not overdue (closed)
  const mk = (n, o) => {
    const createdAt = now + o.created;
    return {
      ticketId: `TKT-${9000 + n}`, title: `Ticket ${n}`, description: `Verify ticket ${n}`,
      category: o.category, priority: o.priority, status: o.status, customerId: cust._id,
      assignedAgentId: o.agent?._id ?? null,
      firstResponseAt: o.fr === undefined ? null : at(createdAt + o.fr),
      firstResponseDeadline: at(createdAt + o.frDeadline),
      resolutionDeadline: at(createdAt + o.resDeadline),
      resolvedAt: o.res === undefined ? null : at(createdAt + o.res),
      needsAttention: Boolean(o.needsAttention),
      createdAt: at(createdAt), updatedAt: at(createdAt),
    };
  };
  const docs = [
    mk(1, { category: "PAYMENT", priority: "HIGH", status: "RESOLVED", agent: a1, created: -10 * HOUR, fr: 30 * MIN, frDeadline: HOUR, res: 5 * HOUR, resDeadline: DAY }),
    mk(2, { category: "PAYMENT", priority: "HIGH", status: "CLOSED", agent: a1, created: -50 * HOUR, fr: 2 * HOUR, frDeadline: HOUR, res: 30 * HOUR, resDeadline: DAY }),
    mk(3, { category: "TECHNICAL", priority: "MEDIUM", status: "IN_PROGRESS", agent: a2, created: -10 * HOUR, fr: HOUR, frDeadline: 4 * HOUR, resDeadline: 3 * DAY }),
    mk(4, { category: "TECHNICAL", priority: "CRITICAL", status: "ASSIGNED", agent: a2, created: -HOUR, frDeadline: 15 * MIN, resDeadline: 4 * HOUR }),
    mk(5, { category: "GENERAL", priority: "LOW", status: "OPEN", created: -30 * MIN, frDeadline: DAY, resDeadline: 7 * DAY, needsAttention: true }),
    mk(6, { category: "REFUND", priority: "LOW", status: "WAITING_FOR_CUSTOMER", agent: a1, created: -10 * DAY, fr: HOUR, frDeadline: DAY, resDeadline: 7 * DAY }),
    mk(7, { category: "DELIVERY", priority: "MEDIUM", status: "CLOSED", created: -3 * DAY, frDeadline: 4 * HOUR, resDeadline: 3 * DAY }),
  ];
  await Ticket.collection.insertMany(docs);
  const t3 = await Ticket.findOne({ ticketId: "TKT-9003" }).lean();

  // ================= Analytics (admin) =================
  const ov = await call("GET", "/analytics/overview", T.admin);
  await check("Analytics: overview 200 for admin", () => expect(ov, 200));
  await check("Analytics: overview counts", () =>
    same(pick(ov.data, ["total", "open", "inProgress", "resolved", "closed", "active", "overdue", "needsAttention"]), {
      total: 7, open: 2, inProgress: 2, resolved: 1, closed: 2, active: 3, overdue: 2, needsAttention: 1,
    }));
  await check("Analytics: overview byStatus", () =>
    same(ov.data?.byStatus, { OPEN: 1, ASSIGNED: 1, IN_PROGRESS: 1, WAITING_FOR_CUSTOMER: 1, RESOLVED: 1, CLOSED: 2 }));
  // (30 + 120 + 60 + 60) / 4 = 67.5 ; (300 + 1800) / 2 = 1050
  await check("Analytics: average first response 67.5 min, resolution 1050 min", () =>
    same(pick(ov.data, ["avgFirstResponseMinutes", "avgResolutionMinutes"]), { avgFirstResponseMinutes: 67.5, avgResolutionMinutes: 1050 }));

  const byCat = await call("GET", "/analytics/tickets-by-category", T.admin);
  await check("Analytics: tickets by category, zero categories included", () =>
    same(byCat.data, [
      { category: "PAYMENT", count: 2 }, { category: "TECHNICAL", count: 2 }, { category: "ACCOUNT", count: 0 },
      { category: "DELIVERY", count: 1 }, { category: "REFUND", count: 1 }, { category: "GENERAL", count: 1 },
    ]));
  const byPri = await call("GET", "/analytics/tickets-by-priority", T.admin);
  await check("Analytics: tickets by priority", () =>
    same(byPri.data, [
      { priority: "CRITICAL", count: 1 }, { priority: "HIGH", count: 2 }, { priority: "MEDIUM", count: 2 }, { priority: "LOW", count: 2 },
    ]));

  const slaR = await call("GET", "/analytics/sla-performance", T.admin);
  // First response: met T1,T3,T6 = 3; breached T2,T4 = 2; pending T5 = 1 -> 60%
  // Resolution: met T1 = 1; breached T2,T6 = 2; pending T3,T4,T5 = 3 -> 33.3%
  await check("Analytics: SLA overall first response 3 met / 2 breached / 1 pending (60%)", () =>
    same(slaR.data?.overall?.firstResponse, { met: 3, breached: 2, pending: 1, metPercent: 60 }));
  await check("Analytics: SLA overall resolution 1 met / 2 breached / 3 pending (33.3%)", () =>
    same(slaR.data?.overall?.resolution, { met: 1, breached: 2, pending: 3, metPercent: 33.3 }));
  const slaBy = Object.fromEntries((slaR.data?.byPriority ?? []).map((r) => [r.priority, r]));
  await check("Analytics: SLA by priority (HIGH 1/1 both; CRITICAL breached first response)", () =>
    same(
      [slaBy.HIGH?.firstResponse, slaBy.HIGH?.resolution, slaBy.CRITICAL?.firstResponse, slaBy.CRITICAL?.resolution],
      [
        { met: 1, breached: 1, pending: 0, metPercent: 50 },
        { met: 1, breached: 1, pending: 0, metPercent: 50 },
        { met: 0, breached: 1, pending: 0, metPercent: 0 },
        { met: 0, breached: 0, pending: 1, metPercent: null },
      ]
    ));
  await check("Analytics: closed-without-response ticket (T7) is left out of SLA counts", () =>
    same([slaBy.MEDIUM?.tickets, slaBy.MEDIUM?.firstResponse, slaBy.MEDIUM?.resolution], [
      2,
      { met: 1, breached: 0, pending: 0, metPercent: 100 },
      { met: 0, breached: 0, pending: 1, metPercent: null },
    ]));

  const perf = await call("GET", "/analytics/agent-performance", T.admin);
  const perfOf = (agent) => perf.data?.find((p) => String(p.agent._id) === String(agent._id));
  const perfKeys = ["assigned", "active", "resolved", "overdue", "avgFirstResponseMinutes", "avgResolutionMinutes", "firstResponseSlaMetPercent", "resolutionSlaMetPercent"];
  // a1: T1,T2,T6. FR (30+120+60)/3 = 70; res (300+1800)/2 = 1050; FR met 2/3 = 66.7%; res met 1/(1+2) = 33.3%
  await check("Analytics: agent performance for Agent One", () =>
    same(pick(perfOf(a1), perfKeys), {
      assigned: 3, active: 1, resolved: 2, overdue: 1, avgFirstResponseMinutes: 70, avgResolutionMinutes: 1050,
      firstResponseSlaMetPercent: 66.7, resolutionSlaMetPercent: 33.3,
    }));
  // a2: T3,T4. FR 60; no resolutions; FR met 1/2 = 50%; resolution none met/breached -> null
  await check("Analytics: agent performance for Agent Two", () =>
    same(pick(perfOf(a2), perfKeys), {
      assigned: 2, active: 2, resolved: 0, overdue: 1, avgFirstResponseMinutes: 60, avgResolutionMinutes: null,
      firstResponseSlaMetPercent: 50, resolutionSlaMetPercent: null,
    }));

  // Date range: from 2 days ago drops T2 (-50h), T6 (-10d), T7 (-3d)
  const fromIso = new Date(now - 2 * DAY).toISOString();
  const ranged = await call("GET", `/analytics/overview?from=${encodeURIComponent(fromIso)}`, T.admin);
  await check("Analytics: ?from filter narrows to 4 tickets", () => expect(ranged, 200, ranged.data?.total === 4));
  await check("Analytics: invalid from date -> 400", async () => {
    const r = await call("GET", "/analytics/overview?from=yesterday", T.admin);
    return expect(r, 400, fieldError(r, "from"));
  });
  await check("Analytics: to before from -> 400", async () => {
    const r = await call("GET", "/analytics/overview?from=2026-12-10&to=2026-12-01", T.admin);
    return expect(r, 400, fieldError(r, "to"));
  });

  // ================= Analytics scoping =================
  const ovA2 = await call("GET", "/analytics/overview", T.a2);
  await check("Scope: agent overview counts only their own tickets (2, 1 overdue)", () =>
    expect(ovA2, 200, ovA2.data?.total === 2 && ovA2.data?.overdue === 1));
  const catA2 = await call("GET", "/analytics/tickets-by-category", T.a2);
  await check("Scope: agent category counts only their own (TECHNICAL 2, others 0)", () =>
    expect(catA2, 200, catA2.data?.every((r) => r.count === (r.category === "TECHNICAL" ? 2 : 0))));
  const perfA2 = await call("GET", "/analytics/agent-performance", T.a2);
  await check("Scope: agent performance returns only the agent themselves", () =>
    expect(perfA2, 200, perfA2.data?.length === 1 && String(perfA2.data[0].agent._id) === String(a2._id)));
  for (const path of ["overview", "tickets-by-category", "tickets-by-priority", "agent-performance", "sla-performance"]) {
    await check(`Scope: customer gets 403 on /analytics/${path}`, async () => expect(await call("GET", `/analytics/${path}`, T.cust), 403));
  }
  await check("Scope: no token on analytics -> 401", async () => expect(await call("GET", "/analytics/overview"), 401));

  // ================= Work-queue filters on GET /tickets =================
  const ids = (r) => (r.data?.items ?? []).map((t) => t.ticketId).sort();
  await check("Filter: overdue=true lists T4 and T6 (same rule as analytics)", async () => {
    const r = await call("GET", "/tickets?overdue=true", T.admin);
    return same(ids(r), ["TKT-9004", "TKT-9006"]);
  });
  await check("Filter: needsAttention=true lists T5", async () => {
    const r = await call("GET", "/tickets?needsAttention=true", T.admin);
    return same(ids(r), ["TKT-9005"]);
  });
  await check("Filter: agent overdue only within their own tickets", async () => {
    const r = await call("GET", "/agents/me/tickets?overdue=true", T.a2);
    return same(ids(r), ["TKT-9004"]);
  });
  await check("Filter: overdue combined with category", async () => {
    const r = await call("GET", "/tickets?overdue=true&category=REFUND", T.admin);
    return same(ids(r), ["TKT-9006"]);
  });
  await check("Filter: customer using needsAttention -> 403", async () =>
    expect(await call("GET", "/tickets?needsAttention=true", T.cust), 403));
  await check("Filter: overdue=false -> 400", async () => expect(await call("GET", "/tickets?overdue=false", T.admin), 400));

  // ================= Agent APIs =================
  const wl = await call("GET", `/agents/${a1._id}/workload`, T.admin);
  const serviceWorkload = (await getWorkloads([a1._id])).get(String(a1._id)) ?? 0;
  await check("Workload: admin views Agent One (active 1, overdue 1, resolved in 7 days 2, total 3)", () =>
    same(pick(wl.data, ["active", "overdue", "resolvedLast7Days", "totalAssigned"]), { active: 1, overdue: 1, resolvedLast7Days: 2, totalAssigned: 3 }));
  await check("Workload: matches the assignment service's workload count", () => same(wl.data?.active, serviceWorkload));
  await check("Workload: agent views their own -> 200", async () => expect(await call("GET", `/agents/${a1._id}/workload`, T.a1), 200));
  await check("Workload: agent views another agent -> 403", async () => expect(await call("GET", `/agents/${a1._id}/workload`, T.a2), 403));
  await check("Workload: customer -> 403", async () => expect(await call("GET", `/agents/${a1._id}/workload`, T.cust), 403));
  await check("Workload: non-agent id -> 404", async () => expect(await call("GET", `/agents/${cust._id}/workload`, T.admin), 404));
  await check("Workload: bad id -> 400", async () => expect(await call("GET", `/agents/not-an-id/workload`, T.admin), 400));

  const list = await call("GET", "/agents", T.admin);
  await check("Agents: list shows both agents with active workload (a1 1, a2 2)", () => {
    const m = Object.fromEntries((list.data ?? []).map((a) => [a.email, a.activeWorkload]));
    return same(m, { "a1@verify.test": 1, "a2@verify.test": 2 });
  });
  await check("Agents: list never contains password hashes", () => expect(list, 200, !list.text.includes("password")));
  await check("Agents: filter by category=TECHNICAL", async () => {
    const r = await call("GET", "/agents?category=TECHNICAL", T.admin);
    return expect(r, 200, r.data?.length === 1 && r.data[0].email === "a2@verify.test");
  });
  await check("Agents: invalid availability filter -> 400", async () => expect(await call("GET", "/agents?availability=SLEEPING", T.admin), 400));
  await check("Agents: agent cannot list agents -> 403", async () => expect(await call("GET", "/agents", T.a1), 403));

  const mine = await call("GET", "/agents/me/tickets", T.a1);
  await check("Agents: /agents/me/tickets returns only Agent One's 3 tickets", () =>
    expect(mine, 200, mine.data?.total === 3 && mine.data.items.every((t) => String(t.assignedAgentId) === String(a1._id))));
  await check("Agents: /agents/me/tickets?status=RESOLVED filters", async () => {
    const r = await call("GET", "/agents/me/tickets?status=RESOLVED", T.a1);
    return expect(r, 200, r.data?.total === 1);
  });
  await check("Agents: admin on /agents/me/tickets -> 403", async () => expect(await call("GET", "/agents/me/tickets", T.admin), 403));

  // Availability
  await check("Availability: agent sets own BUSY", async () => {
    const r = await call("PATCH", `/agents/${a2._id}/availability`, T.a2, { availabilityStatus: "BUSY" });
    return expect(r, 200, r.data?.availabilityStatus === "BUSY");
  });
  await check("Availability: agent changing another agent -> 403", async () =>
    expect(await call("PATCH", `/agents/${a1._id}/availability`, T.a2, { availabilityStatus: "OFFLINE" }), 403));
  await check("Availability: invalid value -> 400", async () => {
    const r = await call("PATCH", `/agents/${a1._id}/availability`, T.admin, { availabilityStatus: "ASLEEP" });
    return expect(r, 400, fieldError(r, "availabilityStatus"));
  });
  await check("Availability: before going OFFLINE, Agent One is recommended for PAYMENT", async () =>
    String((await recommendAgent("PAYMENT")).agent?._id) === String(a1._id));
  await check("Availability: admin sets Agent One OFFLINE", async () => {
    const r = await call("PATCH", `/agents/${a1._id}/availability`, T.admin, { availabilityStatus: "OFFLINE" });
    return expect(r, 200, r.data?.availabilityStatus === "OFFLINE");
  });
  await check("Availability: OFFLINE agent is no longer recommended (no agent for PAYMENT)", async () =>
    (await recommendAgent("PAYMENT")).agent === null);
  await check("Availability: going OFFLINE keeps existing tickets assigned", async () =>
    (await Ticket.countDocuments({ assignedAgentId: a1._id })) === 3);
  await call("PATCH", `/agents/${a1._id}/availability`, T.admin, { availabilityStatus: "AVAILABLE" });
  await call("PATCH", `/agents/${a2._id}/availability`, T.admin, { availabilityStatus: "AVAILABLE" });

  // ================= Admin: create / update agents =================
  const newAgent = { name: "Agent Three", email: "a3@verify.test", password: "Agent@1234", supportedCategories: ["DELIVERY", "GENERAL"] };
  const created = await call("POST", "/agents", T.admin, { ...newAgent, role: "ADMIN" });
  await check("Create agent: 201, role AGENT (role in body ignored), no password in response", () =>
    expect(created, 201, created.data?.role === "AGENT" && !("password" in (created.data ?? {}))));
  await check("Create agent: new agent can log in", async () =>
    expect(await call("POST", "/auth/login", undefined, { email: newAgent.email, password: newAgent.password }), 200));
  await check("Create agent: duplicate email -> 409", async () => expect(await call("POST", "/agents", T.admin, newAgent), 409));
  await check("Create agent: missing supportedCategories -> 400", async () => {
    const r = await call("POST", "/agents", T.admin, { ...newAgent, email: "a4@verify.test", supportedCategories: undefined });
    return expect(r, 400, fieldError(r, "supportedCategories"));
  });
  await check("Create agent: unknown category -> 400", async () => {
    const r = await call("POST", "/agents", T.admin, { ...newAgent, email: "a4@verify.test", supportedCategories: ["SHOES"] });
    return expect(r, 400, fieldError(r, "supportedCategories"));
  });
  await check("Create agent: weak password -> 400", async () => {
    const r = await call("POST", "/agents", T.admin, { ...newAgent, email: "a4@verify.test", password: "short" });
    return expect(r, 400, fieldError(r, "password"));
  });
  await check("Create agent: customer -> 403", async () => expect(await call("POST", "/agents", T.cust, { ...newAgent, email: "a5@verify.test" }), 403));
  await check("Update agent: categories changed", async () => {
    const r = await call("PATCH", `/agents/${created.data?._id}`, T.admin, { supportedCategories: ["DELIVERY"] });
    return expect(r, 200, JSON.stringify(r.data?.supportedCategories) === '["DELIVERY"]');
  });
  await check("Update agent: customer id -> 404", async () =>
    expect(await call("PATCH", `/agents/${cust._id}`, T.admin, { supportedCategories: ["DELIVERY"] }), 404));
  await check("Update agent: empty body -> 400", async () => expect(await call("PATCH", `/agents/${a1._id}`, T.admin, {}), 400));

  // ================= Admin: users =================
  await check("Users: role=CUSTOMER lists only customers", async () => {
    const r = await call("GET", "/users?role=CUSTOMER", T.admin);
    return expect(r, 200, r.data?.total === 1 && r.data.items[0].email === "c1@verify.test");
  });
  await check("Users: search by q matches name or email", async () => {
    const r = await call("GET", "/users?q=agent%20t", T.admin);
    return expect(r, 200, r.data?.total === 2);
  });
  await check("Users: q with regex characters is treated literally", async () => {
    const r = await call("GET", `/users?q=${encodeURIComponent(".*")}`, T.admin);
    return expect(r, 200, r.data?.total === 0);
  });
  await check("Users: agent -> 403", async () => expect(await call("GET", "/users", T.a1), 403));

  await check("Status: admin cannot deactivate themselves -> 400", async () =>
    expect(await call("PATCH", `/users/${admin._id}/status`, T.admin, { isActive: false }), 400));
  await check("Status: isActive must be a boolean -> 400", async () => {
    const r = await call("PATCH", `/users/${a2._id}/status`, T.admin, { isActive: "no" });
    return expect(r, 400, fieldError(r, "isActive"));
  });
  const deact = await call("PATCH", `/users/${a2._id}/status`, T.admin, { isActive: false });
  await check("Status: deactivating Agent Two flags their 2 active tickets", () =>
    expect(deact, 200, deact.data?.flaggedTickets === 2 && deact.data?.user?.isActive === false));
  await check("Status: flagged tickets have needsAttention", async () =>
    (await Ticket.countDocuments({ assignedAgentId: a2._id, needsAttention: true })) === 2);
  await check("Status: deactivated agent's existing token -> 403", async () => expect(await call("GET", "/auth/me", T.a2), 403));
  await check("Status: deactivated agent is never recommended", async () => (await recommendAgent("TECHNICAL")).agent === null);
  await check("Status: reactivate -> token works again", async () => {
    await call("PATCH", `/users/${a2._id}/status`, T.admin, { isActive: true });
    return expect(await call("GET", "/auth/me", T.a2), 200);
  });
  await check("Status: unknown user -> 404", async () =>
    expect(await call("PATCH", `/users/${new mongoose.Types.ObjectId()}/status`, T.admin, { isActive: true }), 404));

  // ================= SLA configuration =================
  const slaList = await call("GET", "/sla-configurations", T.admin);
  await check("SLA: lists all 4 priorities (defaults when not configured)", () =>
    expect(slaList, 200, slaList.data?.length === 4 && slaList.data.every((r) => r.source === "default")));
  const put = await call("PUT", "/sla-configurations/MEDIUM", T.admin, { firstResponseMinutes: 30, resolutionMinutes: 600 });
  await check("SLA: update MEDIUM to 30 / 600 minutes", () =>
    expect(put, 200, put.data?.firstResponseMinutes === 30 && put.data?.resolutionMinutes === 600 && put.data?.source === "database"));
  await check("SLA: resolution shorter than first response -> 400", async () => {
    const r = await call("PUT", "/sla-configurations/MEDIUM", T.admin, { firstResponseMinutes: 60, resolutionMinutes: 30 });
    return expect(r, 400, fieldError(r, "resolutionMinutes"));
  });
  await check("SLA: zero / non-integer minutes -> 400", async () => {
    const r = await call("PUT", "/sla-configurations/MEDIUM", T.admin, { firstResponseMinutes: 0, resolutionMinutes: 1.5 });
    return expect(r, 400, fieldError(r, "firstResponseMinutes"));
  });
  await check("SLA: unknown priority -> 400", async () =>
    expect(await call("PUT", "/sla-configurations/URGENT", T.admin, { firstResponseMinutes: 5, resolutionMinutes: 50 }), 400));
  await check("SLA: agent -> 403", async () => expect(await call("GET", "/sla-configurations", T.a1), 403));
  const newTicket = await call("POST", "/tickets", T.admin, {
    customerId: String(cust._id), title: "Feature question", description: "The export button is slow", category: "TECHNICAL", priority: "MEDIUM",
  });
  await check("SLA: new MEDIUM ticket gets the new 30-minute first response target", () => {
    const d = newTicket.data;
    const fr = (new Date(d?.firstResponseDeadline) - new Date(d?.createdAt)) / MIN;
    const res = (new Date(d?.resolutionDeadline) - new Date(d?.createdAt)) / MIN;
    return expect(newTicket, 201, fr === 30 && res === 600);
  });
  await check("SLA: existing MEDIUM ticket's deadlines are unchanged", async () => {
    const after = await Ticket.findById(t3._id).lean();
    return after.firstResponseDeadline.getTime() === t3.firstResponseDeadline.getTime() &&
      after.resolutionDeadline.getTime() === t3.resolutionDeadline.getTime();
  });

  // ================= PATCH /auth/me =================
  await check("Profile: name change", async () => {
    const r = await call("PATCH", "/auth/me", T.cust, { name: "Carlos Renamed" });
    return expect(r, 200, r.data?.user?.name === "Carlos Renamed");
  });
  for (const [field, value] of [["role", "ADMIN"], ["email", "x@verify.test"], ["isActive", false]]) {
    await check(`Profile: cannot change ${field} -> 400`, async () => {
      const r = await call("PATCH", "/auth/me", T.cust, { [field]: value });
      const user = await User.findById(cust._id).lean();
      return expect(r, 400, fieldError(r, field) && user.role === "CUSTOMER" && user.email === "c1@verify.test" && user.isActive);
    });
  }
  await check("Profile: new password without current password -> 400", async () => {
    const r = await call("PATCH", "/auth/me", T.cust, { newPassword: "NewPass1234" });
    return expect(r, 400, fieldError(r, "currentPassword"));
  });
  await check("Profile: wrong current password -> 400 (not 401)", async () => {
    const r = await call("PATCH", "/auth/me", T.cust, { currentPassword: "Wrong1234", newPassword: "NewPass1234" });
    return expect(r, 400, fieldError(r, "currentPassword"));
  });
  await check("Profile: weak new password -> 400", async () => {
    const r = await call("PATCH", "/auth/me", T.cust, { currentPassword: "Customer@1234", newPassword: "abc" });
    return expect(r, 400, fieldError(r, "newPassword"));
  });
  await check("Profile: password change, then login with the new password", async () => {
    const r = await call("PATCH", "/auth/me", T.cust, { currentPassword: "Customer@1234", newPassword: "NewPass1234" });
    const login = await call("POST", "/auth/login", undefined, { email: "c1@verify.test", password: "NewPass1234" });
    const old = await call("POST", "/auth/login", undefined, { email: "c1@verify.test", password: "Customer@1234" });
    return expect(r, 200, login.status === 200 && old.status === 401 && !r.text.includes("$2b$"));
  });
  await check("Profile: empty body -> 400", async () => expect(await call("PATCH", "/auth/me", T.cust, {}), 400));
}

async function main() {
  try {
    await mongoose.connect(env.mongodbUri, { dbName: VERIFY_DB });
  } catch (error) {
    console.error(`FAIL  Could not connect to MongoDB: ${error.message}`);
    process.exitCode = 1;
    return;
  }
  if (mongoose.connection.name !== VERIFY_DB) {
    console.error(`FAIL  Connected to "${mongoose.connection.name}", expected "${VERIFY_DB}". Nothing was written.`);
    await mongoose.disconnect();
    process.exitCode = 1;
    return;
  }
  console.log(`Using throwaway database "${VERIFY_DB}" (dev data is not touched)\n`);

  let server;
  try {
    await mongoose.connection.dropDatabase();
    for (const Model of ALL_MODELS) await Model.syncIndexes();
    server = await new Promise((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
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
