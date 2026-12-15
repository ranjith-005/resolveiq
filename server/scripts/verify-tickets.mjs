// Tickets + comments API verification: `npm run verify:tickets`.
// Starts the real Express app in-process on a random port and calls it over HTTP.
// Runs ONLY against a throwaway database (resolveiq_verify) on the cluster in .env and drops that
// database at the end, even if a check fails. The dev data is never read or written.
import mongoose from "mongoose";
import { env } from "../src/config/env.js";
import app from "../src/app.js";
import { User, Counter, Ticket, Comment, ActivityLog, SLAConfiguration } from "../src/models/index.js";
import { signToken } from "../src/services/authService.js";
import { calculateDeadlines, getSlaState } from "../src/services/sla.service.js";
import { ROLES, STATUSES, ACTIVITY_ACTIONS as A } from "../src/utils/constants.js";

const VERIFY_DB = "resolveiq_verify";
const ALL_MODELS = [User, Counter, Ticket, Comment, ActivityLog, SLAConfiguration];
const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;
const { OPEN, ASSIGNED, IN_PROGRESS, WAITING_FOR_CUSTOMER, RESOLVED, CLOSED } = STATUSES;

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
const minutesBetween = (a, b) => (new Date(b) - new Date(a)) / MIN;
const logsFor = (ticketId, action) => ActivityLog.find({ ticketId, action }).sort({ createdAt: 1, _id: 1 }).lean();

async function runChecks() {
  // ---------- Setup: users and one database SLA config (HIGH overrides the defaults) ----------
  const mk = (name, email, role, extra = {}) => User.create({ name, email, password: "Secret123", role, ...extra });
  const c1 = await mk("Cara One", "c1@example.test", ROLES.CUSTOMER);
  const c2 = await mk("Cody Two", "c2@example.test", ROLES.CUSTOMER);
  const cInactive = await mk("Ina Active", "ci@example.test", ROLES.CUSTOMER, { isActive: false });
  const ag1 = await mk("Agent One", "a1@example.test", ROLES.AGENT);
  const ag2 = await mk("Agent Two", "a2@example.test", ROLES.AGENT);
  const admin = await mk("Ada Admin", "admin@example.test", ROLES.ADMIN);
  await SLAConfiguration.create({ priority: "HIGH", firstResponseMinutes: 30, resolutionMinutes: 600 });
  const T = {
    c1: signToken(c1),
    c2: signToken(c2),
    ag1: signToken(ag1),
    ag2: signToken(ag2),
    admin: signToken(admin),
  };
  const assign = (ticket, agent, status = ASSIGNED) =>
    Ticket.updateOne({ _id: ticket._id }, { $set: { assignedAgentId: agent._id, status } });

  // ---------- Create ----------
  const r1 = await call("POST", "/tickets", T.c1, { title: "Printer offline", description: "The office printer is offline." });
  const t1 = r1.data;
  // Phase 4: with no category sent, "Printer offline" classifies as GENERAL (low confidence),
  // and GENERAL's default priority is LOW.
  await check("Create: customer gets 201, classified GENERAL / LOW / OPEN", () =>
    expect(r1, 201, t1?.category === "GENERAL" && t1?.priority === "LOW" && t1?.status === OPEN));
  await check("Create: ticketId is TKT-<number> and belongs to the customer", () =>
    ({ ok: /^TKT-\d+$/.test(t1?.ticketId) && t1?.customerId === String(c1._id), detail: JSON.stringify(t1) }));
  await check("Create: LOW deadlines from defaults (1440 / 10080 minutes after createdAt)", () => ({
    ok: minutesBetween(t1.createdAt, t1.firstResponseDeadline) === 1440 && minutesBetween(t1.createdAt, t1.resolutionDeadline) === 10080,
    detail: `${t1.createdAt} ${t1.firstResponseDeadline} ${t1.resolutionDeadline}`,
  }));
  await check("Create: response includes computed sla state", () =>
    t1?.sla?.isFirstResponseOverdue === false && t1?.sla?.isResolutionOverdue === false);
  await check("Create: TICKET_CREATED activity logged with category and priority", async () => {
    const logs = await logsFor(t1._id, A.TICKET_CREATED);
    return { ok: logs.length === 1 && logs[0].newValue?.priority === "LOW" && String(logs[0].performedBy) === String(c1._id), detail: JSON.stringify(logs) };
  });

  const r2 = await call("POST", "/tickets", T.c1, {
    title: "Payment failed twice",
    // Phase 4: customers can't set priority any more, so the text itself must classify as HIGH.
    description: "My payment was deducted but the order failed.",
    category: "PAYMENT",
    priority: "HIGH",
  });
  const t2 = r2.data;
  await check("Create: HIGH deadlines come from the database config (30 / 600), not defaults", () => ({
    ok: r2.status === 201 && minutesBetween(t2.createdAt, t2.firstResponseDeadline) === 30 && minutesBetween(t2.createdAt, t2.resolutionDeadline) === 600,
    detail: summary(r2),
  }));

  await check("Create: agent gets 403", async () =>
    expect(await call("POST", "/tickets", T.ag1, { title: "x", description: "y" }), 403));
  await check("Create: admin without customerId gets 400 errors[customerId]", async () => {
    const r = await call("POST", "/tickets", T.admin, { title: "x", description: "y" });
    return { ok: fieldError(r, "customerId"), detail: summary(r) };
  });
  await check("Create: admin with an agent as customerId gets 400", async () => {
    const r = await call("POST", "/tickets", T.admin, { title: "x", description: "y", customerId: String(ag1._id) });
    return { ok: fieldError(r, "customerId"), detail: summary(r) };
  });
  await check("Create: admin with an inactive customer gets 400", async () => {
    const r = await call("POST", "/tickets", T.admin, { title: "x", description: "y", customerId: String(cInactive._id) });
    return { ok: fieldError(r, "customerId"), detail: summary(r) };
  });
  const r3 = await call("POST", "/tickets", T.admin, {
    title: "Parcel delivery is late",
    description: "Delivery was due last week.",
    category: "DELIVERY",
    priority: "LOW",
    customerId: String(c2._id),
  });
  const t3 = r3.data;
  await check("Create: admin with a valid customerId creates the ticket for that customer", () =>
    expect(r3, 201, t3?.customerId === String(c2._id)));
  await check("Create: customer sending customerId gets 400", async () => {
    const r = await call("POST", "/tickets", T.c1, { title: "x", description: "y", customerId: String(c2._id) });
    return { ok: fieldError(r, "customerId"), detail: summary(r) };
  });
  await check("Create: missing title gets 400 errors[title]", async () => {
    const r = await call("POST", "/tickets", T.c1, { description: "y" });
    return { ok: fieldError(r, "title"), detail: summary(r) };
  });
  await check("Create: title over 150 characters gets 400", async () => {
    const r = await call("POST", "/tickets", T.c1, { title: "t".repeat(151), description: "y" });
    return { ok: fieldError(r, "title"), detail: summary(r) };
  });
  await check("Create: invalid category / priority get 400", async () => {
    const r = await call("POST", "/tickets", T.c1, { title: "x", description: "y", category: "FOOD", priority: "URGENT" });
    return { ok: fieldError(r, "category") && fieldError(r, "priority"), detail: summary(r) };
  });
  await check("Create: title sent as an array gets 400", async () => {
    const r = await call("POST", "/tickets", T.c1, { title: ["x"], description: "y" });
    return { ok: fieldError(r, "title"), detail: summary(r) };
  });

  await assign(t2, ag1); // t2: ASSIGNED to agent 1 (no assignment endpoint yet)

  // ---------- Access ----------
  const otherCustomerCalls = [
    ["GET", `/tickets/${t1._id}`],
    ["GET", `/tickets/${t1.ticketId}`],
    ["PATCH", `/tickets/${t1._id}`, { title: "hijack" }],
    ["DELETE", `/tickets/${t1._id}`],
    ["GET", `/tickets/${t1._id}/activity`],
    ["GET", `/tickets/${t1._id}/comments`],
    ["POST", `/tickets/${t1._id}/comments`, { message: "hi" }],
  ];
  for (const [method, path, body] of otherCustomerCalls) {
    await check(`Access: other customer ${method} ${path.replace(String(t1._id), ":_id")} gets 404`, async () =>
      expect(await call(method, path, T.c2, body), 404));
  }
  await check("Access: the other customer's failed PATCH changed nothing", async () =>
    (await Ticket.findById(t1._id).lean()).title === "Printer offline");
  await check("Access: owner can fetch by lower-case ticket code", async () =>
    expect(await call("GET", `/tickets/${t1.ticketId.toLowerCase()}`, T.c1), 200));
  await check("Access: agent gets 404 for a ticket assigned to another agent", async () =>
    expect(await call("GET", `/tickets/${t2._id}`, T.ag2), 404));
  await check("Access: agent gets 404 for an unassigned ticket", async () =>
    expect(await call("GET", `/tickets/${t1._id}`, T.ag1), 404));
  await check("Access: assigned agent can fetch the ticket", async () =>
    expect(await call("GET", `/tickets/${t2.ticketId}`, T.ag1), 200));
  await check("Access: admin can fetch any ticket", async () => expect(await call("GET", `/tickets/${t3._id}`, T.admin), 200));
  await check("Access: invalid id gets 400 errors[id]", async () => {
    const r = await call("GET", "/tickets/not-an-id", T.c1);
    return { ok: fieldError(r, "id"), detail: summary(r) };
  });
  await check("Access: unknown ids get 404", async () => {
    const a = await call("GET", `/tickets/${new mongoose.Types.ObjectId()}`, T.admin);
    const b = await call("GET", "/tickets/TKT-999999", T.admin);
    return { ok: a.status === 404 && b.status === 404, detail: `${summary(a)} | ${summary(b)}` };
  });
  await check("Access: no token gets 401", async () => expect(await call("GET", "/tickets"), 401));
  await check("Get: customer and agent populated with name and email only", async () => {
    const r = await call("GET", `/tickets/${t2._id}`, T.ag1);
    const keys = (o) => Object.keys(o ?? {}).sort().join(",");
    return {
      ok: r.status === 200 && keys(r.data.customerId) === "_id,email,name" && keys(r.data.assignedAgentId) === "_id,email,name" && !!r.data.sla,
      detail: summary(r),
    };
  });

  // ---------- List ----------
  const list = async (token, qs = "") => call("GET", `/tickets${qs}`, token);
  const ids = (r) => (r.data?.items ?? []).map((t) => t.ticketId);
  await check("List: customer sees only their own tickets", async () => {
    const r = await list(T.c1);
    return expect(r, 200, r.data.total === 2 && r.data.items.every((t) => t.customerId === String(c1._id)));
  });
  await check("List: other customer sees only theirs", async () => {
    const r = await list(T.c2);
    return expect(r, 200, r.data.total === 1 && ids(r)[0] === t3.ticketId);
  });
  await check("List: agents see only tickets assigned to them", async () => {
    const a = await list(T.ag1);
    const b = await list(T.ag2);
    return { ok: a.data.total === 1 && ids(a)[0] === t2.ticketId && b.data.total === 0, detail: `${summary(a)} | ${summary(b)}` };
  });
  await check("List: admin sees all, default page 1 / limit 20", async () => {
    const r = await list(T.admin);
    return expect(r, 200, r.data.total === 3 && r.data.page === 1 && r.data.limit === 20);
  });
  await check("List: every item has sla state", async () =>
    (await list(T.admin)).data.items.every((t) => typeof t.sla?.isFirstResponseOverdue === "boolean"));
  await check("List: status / category / priority filters", async () => {
    const s = await list(T.admin, "?status=ASSIGNED");
    const c = await list(T.admin, "?category=DELIVERY");
    const p = await list(T.admin, "?priority=HIGH");
    return {
      ok: ids(s).join() === t2.ticketId && ids(c).join() === t3.ticketId && ids(p).join() === t2.ticketId,
      detail: `${ids(s)} | ${ids(c)} | ${ids(p)}`,
    };
  });
  await check("List: q text search, scoped by role", async () => {
    const a = await list(T.admin, "?q=printer");
    const b = await list(T.c2, "?q=printer");
    return { ok: ids(a).join() === t1.ticketId && b.data.total === 0, detail: `${summary(a)} | ${summary(b)}` };
  });
  await check("List: sort createdAt / -createdAt / firstResponseDeadline", async () => {
    const asc = ids(await list(T.admin, "?sort=createdAt")).join();
    const desc = ids(await list(T.admin, "?sort=-createdAt")).join();
    const dl = ids(await list(T.admin, "?sort=firstResponseDeadline")).join();
    return {
      ok:
        asc === [t1, t2, t3].map((t) => t.ticketId).join() &&
        desc === [t3, t2, t1].map((t) => t.ticketId).join() &&
        dl === [t2, t1, t3].map((t) => t.ticketId).join(), // HIGH 30m, then LOW 1440m (t1 created before t3)
      detail: `${asc} | ${desc} | ${dl}`,
    };
  });
  await check("List: paging", async () => {
    const p1 = await list(T.admin, "?limit=2&page=1&sort=createdAt");
    const p2 = await list(T.admin, "?limit=2&page=2&sort=createdAt");
    return {
      ok: p1.data.items.length === 2 && p2.data.items.length === 1 && p1.data.total === 3 && p2.data.page === 2 && p2.data.limit === 2,
      detail: `${summary(p1)} | ${summary(p2)}`,
    };
  });
  for (const qs of ["?limit=51", "?limit=0", "?page=0", "?page=1001", "?page=abc", "?status=FOO", "?sort=title", "?status=OPEN&status=CLOSED"]) {
    await check(`List: invalid query ${qs} gets 400`, async () => expect(await list(T.admin, qs), 400));
  }

  // ---------- SLA service ----------
  const now = new Date();
  const past = new Date(now.getTime() - MIN);
  const future = new Date(now.getTime() + MIN);
  await check("SLA: no response and first deadline passed -> first response overdue", () =>
    getSlaState({ status: OPEN, firstResponseAt: null, firstResponseDeadline: past, resolutionDeadline: future }, now).isFirstResponseOverdue === true);
  await check("SLA: responded -> first response not overdue", () =>
    getSlaState({ status: IN_PROGRESS, firstResponseAt: past, firstResponseDeadline: past, resolutionDeadline: future }, now).isFirstResponseOverdue === false);
  await check("SLA: resolution deadline passed -> resolution overdue", () =>
    getSlaState({ status: IN_PROGRESS, firstResponseAt: past, firstResponseDeadline: past, resolutionDeadline: past }, now).isResolutionOverdue === true);
  await check("SLA: RESOLVED and CLOSED are never overdue", () =>
    [RESOLVED, CLOSED].every((status) => {
      const s = getSlaState({ status, firstResponseAt: null, firstResponseDeadline: past, resolutionDeadline: past }, now);
      return !s.isFirstResponseOverdue && !s.isResolutionOverdue;
    }));
  await check("SLA: deadlines in the future -> nothing overdue", () => {
    const s = getSlaState({ status: OPEN, firstResponseAt: null, firstResponseDeadline: future, resolutionDeadline: future }, now);
    return !s.isFirstResponseOverdue && !s.isResolutionOverdue;
  });
  await check("SLA: calculateDeadlines falls back to defaults (CRITICAL 15 / 240)", async () => {
    const d = await calculateDeadlines("CRITICAL", now);
    return minutesBetween(now, d.firstResponseDeadline) === 15 && minutesBetween(now, d.resolutionDeadline) === 240;
  });
  await check("SLA: an inactive database config is ignored", async () => {
    await SLAConfiguration.create({ priority: "LOW", firstResponseMinutes: 1, resolutionMinutes: 2, isActive: false });
    const d = await calculateDeadlines("LOW", now);
    return minutesBetween(now, d.firstResponseDeadline) === 1440;
  });

  // ---------- Priority change and SLA recalculation (t1, no first response yet) ----------
  await check("Priority: change before first response recalculates deadlines from createdAt", async () => {
    const r = await call("PATCH", `/tickets/${t1._id}`, T.admin, { priority: "HIGH" });
    return expect(
      r,
      200,
      r.data?.priority === "HIGH" &&
        minutesBetween(t1.createdAt, r.data.firstResponseDeadline) === 30 &&
        minutesBetween(t1.createdAt, r.data.resolutionDeadline) === 600
    );
  });
  await check("Priority: PRIORITY_CHANGED logged LOW -> HIGH", async () => {
    const logs = await logsFor(t1._id, A.PRIORITY_CHANGED);
    return { ok: logs.length === 1 && logs[0].previousValue === "LOW" && logs[0].newValue === "HIGH", detail: JSON.stringify(logs) };
  });
  await call("POST", `/tickets/${t1._id}/comments`, T.admin, { message: "Looking into it." });
  await check("Priority: change after first response keeps deadlines", async () => {
    const before = await Ticket.findById(t1._id).lean();
    const r = await call("PATCH", `/tickets/${t1._id}`, T.admin, { priority: "LOW" });
    return expect(
      r,
      200,
      before.firstResponseAt &&
        r.data?.priority === "LOW" &&
        new Date(r.data.firstResponseDeadline).getTime() === before.firstResponseDeadline.getTime() &&
        new Date(r.data.resolutionDeadline).getTime() === before.resolutionDeadline.getTime()
    );
  });

  // ---------- PATCH field rules ----------
  await check("Patch: customer edits title while OPEN", async () => {
    const r = await call("PATCH", `/tickets/${t1._id}`, T.c1, { title: "Printer offline again" });
    return expect(r, 200, r.data?.title === "Printer offline again");
  });
  await check("Patch: customer sending priority gets 400 errors[priority]", async () => {
    const r = await call("PATCH", `/tickets/${t1._id}`, T.c1, { priority: "CRITICAL" });
    return { ok: fieldError(r, "priority"), detail: summary(r) };
  });
  await check("Patch: unknown / protected fields get 400 listing each field", async () => {
    const r = await call("PATCH", `/tickets/${t1._id}`, T.admin, { assignedAgentId: String(ag1._id), customerId: String(c2._id) });
    return { ok: fieldError(r, "assignedAgentId") && fieldError(r, "customerId"), detail: summary(r) };
  });
  await check("Patch: empty body gets 400", async () => expect(await call("PATCH", `/tickets/${t1._id}`, T.admin, {}), 400));
  await check("Patch: agent sending title gets 400 errors[title]", async () => {
    const r = await call("PATCH", `/tickets/${t2._id}`, T.ag1, { title: "x" });
    return { ok: fieldError(r, "title"), detail: summary(r) };
  });
  await check("Patch: customer cannot edit title once not OPEN", async () => {
    const r = await call("PATCH", `/tickets/${t2._id}`, T.c1, { title: "x" });
    return { ok: r.status === 400 && /OPEN/.test(r.body?.message), detail: summary(r) };
  });
  await check("Patch: invalid status value gets 400", async () => {
    const r = await call("PATCH", `/tickets/${t2._id}`, T.ag1, { status: "DONE" });
    return { ok: fieldError(r, "status"), detail: summary(r) };
  });
  await check("Patch: agent changes category, CATEGORY_CHANGED logged", async () => {
    const r = await call("PATCH", `/tickets/${t2._id}`, T.ag1, { category: "REFUND" });
    const logs = await logsFor(t2._id, A.CATEGORY_CHANGED);
    return expect(r, 200, r.data?.category === "REFUND" && logs.length === 1 && logs[0].previousValue === "PAYMENT" && logs[0].newValue === "REFUND");
  });

  // ---------- Comments + happy-path transitions on t2 (assigned to agent 1) ----------
  const post = (token, body) => call("POST", `/tickets/${t2._id}/comments`, token, body);
  const setStatus = (token, status, ticket = t2) => call("PATCH", `/tickets/${ticket._id}`, token, { status });

  await check("Transition: ASSIGNED -> RESOLVED rejected with allowed list", async () => {
    const r = await setStatus(T.ag1, RESOLVED);
    return { ok: r.status === 400 && r.body?.errors?.[0]?.message === "Allowed next statuses: IN_PROGRESS", detail: summary(r) };
  });

  const internal = await post(T.ag1, { message: "Secret note: gateway bug", visibility: "INTERNAL" });
  await check("Comment: agent posts INTERNAL note (201)", () => expect(internal, 201, internal.data?.visibility === "INTERNAL"));
  await check("Comment: INTERNAL note does not set firstResponseAt", async () => (await Ticket.findById(t2._id).lean()).firstResponseAt === null);
  const firstPublic = await post(T.ag1, { message: "We are checking your payment." });
  await check("Comment: first PUBLIC agent comment sets firstResponseAt", async () => {
    const t = await Ticket.findById(t2._id).lean();
    return { ok: firstPublic.status === 201 && t.firstResponseAt?.toISOString() === firstPublic.data.createdAt, detail: `${t.firstResponseAt?.toISOString()} vs ${firstPublic.data?.createdAt}` };
  });
  await post(T.ag1, { message: "Second update." });
  await check("Comment: later PUBLIC comments keep the first firstResponseAt", async () =>
    (await Ticket.findById(t2._id).lean()).firstResponseAt.toISOString() === firstPublic.data.createdAt);
  await check("Comment: author populated with name and role only", () => {
    const keys = Object.keys(firstPublic.data?.authorId ?? {}).sort().join(",");
    return { ok: keys === "_id,name,role", detail: keys };
  });

  await check("Transition: ASSIGNED -> IN_PROGRESS", async () => expect(await setStatus(T.ag1, IN_PROGRESS), 200));
  await check("Transition: IN_PROGRESS -> WAITING_FOR_CUSTOMER", async () => expect(await setStatus(T.ag1, WAITING_FOR_CUSTOMER), 200));
  await check("Transition: WAITING_FOR_CUSTOMER -> IN_PROGRESS (agent)", async () => expect(await setStatus(T.ag1, IN_PROGRESS), 200));
  await check("Transition: IN_PROGRESS -> WAITING_FOR_CUSTOMER again", async () => expect(await setStatus(T.ag1, WAITING_FOR_CUSTOMER), 200));

  await check("Comment: customer sending INTERNAL gets 400 errors[visibility]", async () => {
    const r = await post(T.c1, { message: "x", visibility: "INTERNAL" });
    return { ok: fieldError(r, "visibility"), detail: summary(r) };
  });
  await check("Comment: empty and 2001-character messages get 400", async () => {
    const a = await post(T.c1, { message: "   " });
    const b = await post(T.c1, { message: "m".repeat(2001) });
    return { ok: fieldError(a, "message") && fieldError(b, "message"), detail: `${summary(a)} | ${summary(b)}` };
  });
  await check("Comment: invalid visibility gets 400", async () => {
    const r = await post(T.ag1, { message: "x", visibility: "SECRET" });
    return { ok: fieldError(r, "visibility"), detail: summary(r) };
  });
  const reply = await post(T.c1, { message: "Here is my transaction id." });
  await check("Comment: customer reply on WAITING_FOR_CUSTOMER moves ticket to IN_PROGRESS", async () => {
    const t = await Ticket.findById(t2._id).lean();
    return { ok: reply.status === 201 && t.status === IN_PROGRESS, detail: `${summary(reply)} status=${t.status}` };
  });
  await check("Comment: that status change is logged as the customer", async () => {
    const logs = await logsFor(t2._id, A.STATUS_CHANGED);
    const last = logs.at(-1);
    return {
      ok: last?.previousValue === WAITING_FOR_CUSTOMER && last?.newValue === IN_PROGRESS && String(last.performedBy) === String(c1._id),
      detail: JSON.stringify(last),
    };
  });
  await check("Comment: customer reply does not set firstResponseAt", async () =>
    (await Ticket.findById(t2._id).lean()).firstResponseAt.toISOString() === firstPublic.data.createdAt);

  await check("Comment list: customer gets only PUBLIC comments, oldest first", async () => {
    const r = await call("GET", `/tickets/${t2._id}/comments`, T.c1);
    const msgs = (r.data ?? []).map((c) => c.message);
    return {
      ok:
        r.status === 200 &&
        msgs.join("|") === "We are checking your payment.|Second update.|Here is my transaction id." &&
        !r.text.includes("Secret note") &&
        !r.text.includes("INTERNAL"),
      detail: summary(r),
    };
  });
  await check("Comment list: agent and admin also see the INTERNAL note", async () => {
    const a = await call("GET", `/tickets/${t2._id}/comments`, T.ag1);
    const b = await call("GET", `/tickets/${t2._id}/comments`, T.admin);
    return { ok: a.data?.length === 4 && b.data?.length === 4 && a.data[0].visibility === "INTERNAL", detail: `${summary(a)}` };
  });
  await check("Activity: customer never sees entries about INTERNAL comments", async () => {
    const r = await call("GET", `/tickets/${t2._id}/activity`, T.c1);
    const comments = (r.data ?? []).filter((e) => e.action === A.COMMENT_ADDED);
    return {
      ok: r.status === 200 && comments.length === 3 && comments.every((e) => e.newValue.visibility === "PUBLIC") && !r.text.includes("Internal note"),
      detail: summary(r),
    };
  });
  await check("Activity: agent sees all 4 COMMENT_ADDED entries, oldest first", async () => {
    const r = await call("GET", `/tickets/${t2._id}/activity`, T.ag1);
    const comments = (r.data ?? []).filter((e) => e.action === A.COMMENT_ADDED);
    const times = (r.data ?? []).map((e) => new Date(e.createdAt).getTime());
    return {
      ok: comments.length === 4 && times.every((t, i) => i === 0 || t >= times[i - 1]) && r.data[0].action === A.TICKET_CREATED,
      detail: summary(r),
    };
  });

  await check("Transition: IN_PROGRESS -> RESOLVED sets resolvedAt", async () => {
    const r = await setStatus(T.ag1, RESOLVED);
    return expect(r, 200, r.data?.status === RESOLVED && !!r.data.resolvedAt);
  });
  await check("Transition: RESOLVED -> CLOSED by the customer", async () => expect(await setStatus(T.c1, CLOSED), 200, true));
  await check("Transition: CLOSED is final (400, allowed: none)", async () => {
    const r = await setStatus(T.admin, IN_PROGRESS);
    return { ok: r.status === 400 && r.body?.errors?.[0]?.message === "Allowed next statuses: none", detail: summary(r) };
  });
  await check("Comment: posting on a CLOSED ticket gets 400", async () => expect(await post(T.ag1, { message: "late" }), 400));
  await check("Transition: every t2 status change logged with previous/new values", async () => {
    const logs = await logsFor(t2._id, A.STATUS_CHANGED);
    const pairs = logs.map((l) => `${l.previousValue}>${l.newValue}`).join(",");
    const expected = [
      `${ASSIGNED}>${IN_PROGRESS}`,
      `${IN_PROGRESS}>${WAITING_FOR_CUSTOMER}`,
      `${WAITING_FOR_CUSTOMER}>${IN_PROGRESS}`,
      `${IN_PROGRESS}>${WAITING_FOR_CUSTOMER}`,
      `${WAITING_FOR_CUSTOMER}>${IN_PROGRESS}`,
      `${IN_PROGRESS}>${RESOLVED}`,
      `${RESOLVED}>${CLOSED}`,
    ].join(",");
    return { ok: pairs === expected, detail: pairs };
  });

  // ---------- OPEN transitions ----------
  const t4 = (await call("POST", "/tickets", T.c1, { title: "Close me", description: "Duplicate" })).data;
  await check("Transition: OPEN -> ASSIGNED via PATCH is rejected (assignment only)", async () => {
    const r = await setStatus(T.admin, ASSIGNED, t4);
    return { ok: r.status === 400 && r.body?.errors?.[0]?.message === "Allowed next statuses: CLOSED", detail: summary(r) };
  });
  await check("Transition: customer cannot close an OPEN ticket", async () => expect(await setStatus(T.c1, CLOSED, t4), 400));
  await check("Transition: admin OPEN -> CLOSED", async () => expect(await setStatus(T.admin, CLOSED, t4), 200));
  const t7 = (await call("POST", "/tickets", T.c1, { title: "Agent close", description: "x" })).data;
  await assign(t7, ag1, OPEN);
  await check("Transition: agent cannot do OPEN -> CLOSED", async () => expect(await setStatus(T.ag1, CLOSED, t7), 400));

  // ---------- Reopen ----------
  const t5 = (await call("POST", "/tickets", T.c1, { title: "Reopen me", description: "x" })).data;
  await assign(t5, ag1);
  await setStatus(T.ag1, IN_PROGRESS, t5);
  await setStatus(T.ag1, RESOLVED, t5);
  await check("Reopen: customer reopens within 7 days -> IN_PROGRESS (agent assigned), resolvedAt cleared", async () => {
    const r = await setStatus(T.c1, OPEN, t5);
    return expect(r, 200, r.data?.status === IN_PROGRESS && r.data.resolvedAt === null);
  });
  await check("Reopen: TICKET_REOPENED logged RESOLVED -> IN_PROGRESS", async () => {
    const logs = await logsFor(t5._id, A.TICKET_REOPENED);
    return { ok: logs.length === 1 && logs[0].previousValue === RESOLVED && logs[0].newValue === IN_PROGRESS, detail: JSON.stringify(logs) };
  });
  await setStatus(T.ag1, RESOLVED, t5);
  await check("Reopen: agent cannot reopen", async () => expect(await setStatus(T.ag1, IN_PROGRESS, t5), 400));
  await Ticket.updateOne({ _id: t5._id }, { $set: { resolvedAt: new Date(Date.now() - 8 * DAY) } });
  await check("Reopen: customer after 7 days gets 400", async () => {
    const r = await setStatus(T.c1, IN_PROGRESS, t5);
    return { ok: r.status === 400 && /7 days/.test(r.body?.message), detail: summary(r) };
  });
  await check("Reopen: admin after 7 days succeeds", async () => {
    const r = await setStatus(T.admin, IN_PROGRESS, t5);
    return expect(r, 200, r.data?.status === IN_PROGRESS && r.data.resolvedAt === null);
  });
  const t6 = (await call("POST", "/tickets", T.c1, { title: "Unassigned reopen", description: "x" })).data;
  await Ticket.updateOne({ _id: t6._id }, { $set: { status: RESOLVED, resolvedAt: new Date() } });
  await check("Reopen: unassigned ticket reopens to OPEN", async () => {
    const r = await setStatus(T.c1, IN_PROGRESS, t6);
    return expect(r, 200, r.data?.status === OPEN);
  });

  // ---------- Concurrency guard ----------
  await check("Patch: a stale status write is refused with 409", async () => {
    const t = await Ticket.findById(t5._id);
    // Simulate another request changing the status between read and write.
    const orig = Ticket.findOneAndUpdate.bind(Ticket);
    Ticket.findOneAndUpdate = async (...args) => {
      await Ticket.collection.updateOne({ _id: t._id }, { $set: { status: WAITING_FOR_CUSTOMER } });
      return orig(...args);
    };
    try {
      const r = await setStatus(T.ag1, RESOLVED, t5);
      return expect(r, 409, (await Ticket.findById(t5._id).lean()).status === WAITING_FOR_CUSTOMER);
    } finally {
      Ticket.findOneAndUpdate = orig;
    }
  });

  await check("Patch: first response landing mid priority change -> 409, deadlines kept", async () => {
    const t8 = (await call("POST", "/tickets", T.c1, { title: "Race", description: "x" })).data;
    const before = await Ticket.findById(t8._id).lean();
    const orig = Ticket.findOneAndUpdate.bind(Ticket);
    Ticket.findOneAndUpdate = async (...args) => {
      // A first public reply is recorded between the read and the write.
      await Ticket.collection.updateOne({ _id: before._id }, { $set: { firstResponseAt: new Date() } });
      return orig(...args);
    };
    try {
      const r = await call("PATCH", `/tickets/${t8._id}`, T.admin, { priority: "CRITICAL" });
      const after = await Ticket.findById(t8._id).lean();
      return expect(
        r,
        409,
        after.priority === before.priority && after.firstResponseDeadline.getTime() === before.firstResponseDeadline.getTime()
      );
    } finally {
      Ticket.findOneAndUpdate = orig;
    }
  });

  // ---------- Delete ----------
  await check("Delete: customer cannot delete an assigned ticket", async () => {
    const r = await call("DELETE", `/tickets/${t5._id}`, T.c1);
    return { ok: r.status === 400 && /open, unassigned/.test(r.body?.message), detail: summary(r) };
  });
  await check("Delete: agent gets 403", async () => expect(await call("DELETE", `/tickets/${t5._id}`, T.ag1), 403));
  await check("Delete: customer deletes own OPEN unassigned ticket with its comments and logs", async () => {
    const commentsBefore = await Comment.countDocuments({ ticketId: t1._id });
    const r = await call("DELETE", `/tickets/${t1._id}`, T.c1);
    const left = [
      await Ticket.countDocuments({ _id: t1._id }),
      await Comment.countDocuments({ ticketId: t1._id }),
      await ActivityLog.countDocuments({ ticketId: t1._id }),
    ];
    return expect(r, 200, commentsBefore > 0 && left.every((n) => n === 0));
  });
  await check("Delete: admin deletes an assigned, in-progress ticket", async () => {
    const r = await call("DELETE", `/tickets/${t5._id}`, T.admin);
    return expect(r, 200, (await Ticket.countDocuments({ _id: t5._id })) === 0);
  });
  await check("Delete: deleted ticket now returns 404", async () => expect(await call("GET", `/tickets/${t1._id}`, T.c1), 404));

  // ---------- Rate limit: 20 ticket creations per customer per 15 minutes ----------
  const c3 = await mk("Rae Limit", "c3@example.test", ROLES.CUSTOMER);
  const c3Token = signToken(c3);
  const createAs = (token, i) => call("POST", "/tickets", token, { title: `Limit ${i}`, description: "Rate limit check" });
  const statuses = [];
  for (let i = 1; i <= 20; i++) statuses.push((await createAs(c3Token, i)).status);
  await check("Rate limit: a customer's first 20 ticket creations succeed", () => ({
    ok: statuses.every((s) => s === 201),
    detail: statuses.join(","),
  }));
  const over = await createAs(c3Token, 21);
  await check("Rate limit: the 21st creation gets 429 JSON", () => ({
    ok: over.status === 429 && over.body?.success === false && over.body.message === "Too many tickets created, please try again in 15 minutes",
    detail: summary(over),
  }));
  await check("Rate limit: nothing was created by the refused request", async () =>
    (await Ticket.countDocuments({ customerId: c3._id })) === 20);
  await check("Rate limit: keyed per user, another customer on the same IP can still create", async () =>
    expect(await createAs(T.c2, "other"), 201));
  await check("Rate limit: admins are exempt (21 creations all succeed)", async () => {
    const adminStatuses = [];
    for (let i = 1; i <= 21; i++) {
      adminStatuses.push(
        (await call("POST", "/tickets", T.admin, { title: `Admin ${i}`, description: "Bulk entry", customerId: String(c2._id) })).status
      );
    }
    return { ok: adminStatuses.every((s) => s === 201), detail: adminStatuses.join(",") };
  });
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

  let server;
  try {
    await mongoose.connection.dropDatabase(); // leftovers from an interrupted run
    for (const Model of ALL_MODELS) await Model.syncIndexes(); // text index for q, unique keys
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
