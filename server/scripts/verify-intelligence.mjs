// Intelligent processing verification: `npm run verify:intelligence`.
// Classification, priority and assignment services (unit level) plus the ticket-creation wiring
// and the assign / recommend-assignment / classify-preview endpoints over HTTP.
// Runs ONLY against a throwaway database (resolveiq_verify) and drops it at the end, even if a
// check fails. The dev data is never read or written.
import mongoose from "mongoose";
import { env } from "../src/config/env.js";
import app from "../src/app.js";
import { User, Counter, Ticket, Comment, ActivityLog, SLAConfiguration } from "../src/models/index.js";
import { signToken } from "../src/services/authService.js";
import {
  classifyTicket,
  setClassifier,
  getClassifier,
  ruleBasedClassifier,
} from "../src/services/classification.service.js";
import { recommendPriority } from "../src/services/priority.service.js";
import { recommendAgent } from "../src/services/assignment.service.js";
import { ROLES, STATUSES, AVAILABILITY, ACTIVITY_ACTIONS as A, values } from "../src/utils/constants.js";
import { tickets as seedTickets } from "../src/seed/data.js";

const VERIFY_DB = "resolveiq_verify";
const ALL_MODELS = [User, Counter, Ticket, Comment, ActivityLog, SLAConfiguration];
const MIN = 60 * 1000;
const { OPEN, ASSIGNED, IN_PROGRESS, RESOLVED, CLOSED } = STATUSES;
const HIDDEN = ["suggestedCategory", "suggestedPriority", "needsAttention"];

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
const noHiddenFields = (obj) => HIDDEN.every((f) => !(f in (obj ?? {})));
const sameId = (a, b) => String(a) === String(b);

// Both classification and priority, the way ticket creation uses them.
async function analyze(title, description = "") {
  const c = await classifyTicket({ title, description });
  const p = recommendPriority({ description: `${title}\n${description}`, category: c.category });
  return { ...c, priority: p.priority, priorityReason: p.reason, matchedConditions: p.matchedConditions };
}

async function runChecks() {
  // ================= Classification + priority (unit level) =================
  const cases = [
    // [label, title, description, expected category, expected priority or null]
    ["spec example", "Order problem", "My payment was deducted, but my order was not confirmed", "PAYMENT", "HIGH"],
    ["duplicate charge", "Charged twice", "I was charged twice for the same purchase", "PAYMENT", "HIGH"],
    ["site completely down", "Website completely down - cannot load any page", "The whole site returns an error for every page.", "TECHNICAL", "CRITICAL"],
    ["minor app crash", "App crash", "The app crashes when I upload a photo", "TECHNICAL", "MEDIUM"],
    ["login/password problem", "Login issue", "I cannot log in after resetting my password", "ACCOUNT", "HIGH"],
    ["email change", "Email change", "Please help me change the email address on my account", "ACCOUNT", null],
    ["not delivered", "Late order", "My order has not been delivered after 10 days", "DELIVERY", null],
    ["lost parcel", "Lost parcel", "The courier lost my parcel and tracking stopped updating", "DELIVERY", null],
    ["refund for return", "Refund", "I returned the jacket two weeks ago and still have no refund", "REFUND", null],
    ["money back", "Cancelled subscription", "I want my money back for a cancelled subscription", "REFUND", null],
    ["working hours", "Question", "What are your working hours?", "GENERAL", "LOW"],
    ["warranty question", "Warranty", "Does the standard warranty cover accidental damage?", "GENERAL", "LOW"],
  ];
  for (const [label, title, description, category, priority] of cases) {
    await check(`Classify: ${label} -> ${category}${priority ? ` + ${priority}` : ""}`, async () => {
      const r = await analyze(title, description);
      return {
        ok: r.category === category && !r.lowConfidence && (priority === null || r.priority === priority),
        detail: `${r.category} (${r.confidence}) ${r.priority} rules=${r.matchedRules.map((m) => m.id).join(",")}`,
      };
    });
  }
  await check("Classify: gibberish -> GENERAL, low confidence, confidence 0", async () => {
    const r = await analyze("asdkjh qwe", "zzxv plorb");
    return { ok: r.category === "GENERAL" && r.lowConfidence === true && r.confidence === 0, detail: JSON.stringify(r) };
  });
  await check("Classify: a single weak keyword is low confidence", async () => {
    const r = await analyze("app", "");
    return { ok: r.category === "GENERAL" && r.lowConfidence === true && r.confidence < 0.4, detail: JSON.stringify(r) };
  });
  await check("Classify: confidence is always within 0..1", async () => {
    for (const [, title, description] of cases) {
      const r = await analyze(title, description);
      if (!(r.confidence >= 0 && r.confidence <= 1)) return { ok: false, detail: `${title}: ${r.confidence}` };
    }
    return true;
  });
  await check("Classify: matchedRules lists rule id, category, weight and keyword", async () => {
    const r = await analyze("Order problem", "My payment was deducted, but my order was not confirmed");
    const ids = r.matchedRules.map((m) => m.id).sort().join(",");
    return {
      ok: ids === "payment.deducted,payment.payment" && r.matchedRules.every((m) => m.category === "PAYMENT" && m.weight > 0 && m.keyword),
      detail: JSON.stringify(r.matchedRules),
    };
  });
  await check("Priority: returns reason and matchedConditions", async () => {
    const r = recommendPriority({ description: "My payment was deducted, but my order was not confirmed", category: "PAYMENT" });
    return {
      ok: r.priority === "HIGH" && r.reason === "Payment was taken but the order failed" && r.matchedConditions[0]?.id === "payment.deducted_order_failed",
      detail: JSON.stringify(r),
    };
  });
  await check("Priority: CRITICAL beats HIGH when both match", () => {
    const r = recommendPriority({ description: "site is down and I cannot log in", category: "TECHNICAL" });
    return { ok: r.priority === "CRITICAL" && r.matchedConditions.length >= 2, detail: JSON.stringify(r) };
  });
  await check("Priority: no rule -> category default with reason", () => {
    const a = recommendPriority({ description: "hello there", category: "DELIVERY" });
    const b = recommendPriority({ description: "hello there", category: "GENERAL" });
    return { ok: a.priority === "MEDIUM" && b.priority === "LOW" && /Default priority/.test(a.reason), detail: `${JSON.stringify(a)} ${JSON.stringify(b)}` };
  });
  await check("Classifier interface: setClassifier swaps the implementation for every caller", async () => {
    const stub = { name: "stub", classify: async () => ({ category: "REFUND", confidence: 1, lowConfidence: false, matchedRules: [] }) };
    setClassifier(stub);
    try {
      const r = await classifyTicket({ title: "What are your working hours", description: "" });
      return { ok: r.category === "REFUND" && getClassifier().name === "stub", detail: JSON.stringify(r) };
    } finally {
      setClassifier(ruleBasedClassifier);
    }
  });
  await check("Classifier interface: invalid implementation is rejected", () => {
    try {
      setClassifier({ name: "broken" });
      return false;
    } catch {
      return getClassifier() === ruleBasedClassifier;
    }
  });
  await check("Seed data: every event action is a valid ActivityLog action", () => {
    const valid = new Set(values(A));
    const bad = seedTickets.flatMap((t) => t.events).filter((e) => !valid.has(e.action));
    return { ok: bad.length === 0, detail: JSON.stringify(bad) };
  });

  // ================= Setup for assignment / API checks =================
  const mk = (name, email, role, extra = {}) => User.create({ name, email, password: "Secret123", role, ...extra });
  const agent = (name, email, categories, extra = {}) =>
    mk(name, email, ROLES.AGENT, { supportedCategories: categories, availabilityStatus: AVAILABILITY.AVAILABLE, ...extra });

  const c1 = await mk("Cara Customer", "c1@example.test", ROLES.CUSTOMER);
  const admin = await mk("Ada Admin", "admin@example.test", ROLES.ADMIN);
  const r1 = await agent("Rita Refund", "r1@example.test", ["REFUND"]);
  const r2 = await agent("Raj Refund", "r2@example.test", ["REFUND"]);
  const pay = await agent("Priya Pay", "pay@example.test", ["PAYMENT"]);
  const gen = await agent("Gita General", "gen@example.test", ["GENERAL", "ACCOUNT", "TECHNICAL"]);
  const acct = await agent("Arun Account", "acct@example.test", ["ACCOUNT"]);
  const dOffline = await agent("Dev Offline", "doff@example.test", ["DELIVERY"], { availabilityStatus: AVAILABILITY.OFFLINE });
  const dBusy = await agent("Dina Busy", "dbusy@example.test", ["DELIVERY"], { availabilityStatus: AVAILABILITY.BUSY });
  const dInactive = await agent("Dan Inactive", "dina@example.test", ["DELIVERY"], { isActive: false });
  const T = { c1: signToken(c1), admin: signToken(admin), r1: signToken(r1) };

  // Tickets written straight to the DB to control agents' workloads.
  const loadTicket = (agentDoc, status = IN_PROGRESS, category = "REFUND") =>
    Ticket.create({ title: "load", description: "load", category, priority: "LOW", customerId: c1._id, assignedAgentId: agentDoc._id, status });

  // ================= Assignment service =================
  await check("Assign: OFFLINE, BUSY and inactive agents are never picked", async () => {
    const r = await recommendAgent("DELIVERY");
    return { ok: r.agent === null && r.candidates.length === 0 && /No available agent supports DELIVERY/.test(r.reason), detail: JSON.stringify(r) };
  });
  await check("Assign: agents without the category are never picked", async () => {
    const r = await recommendAgent("PAYMENT");
    return { ok: sameId(r.agent?._id, pay._id) && r.candidates.length === 1, detail: JSON.stringify(r) };
  });
  await check("Assign: full tie -> same agent (older account) on 5 repeated calls", async () => {
    const picks = [];
    for (let i = 0; i < 5; i++) picks.push(String((await recommendAgent("REFUND")).agent?._id));
    return { ok: picks.every((p) => p === String(r1._id)), detail: picks.join(",") };
  });
  await loadTicket(r1, RESOLVED); // RESOLVED/CLOSED/OPEN don't count as workload
  await loadTicket(r1, CLOSED);
  await loadTicket(r2, IN_PROGRESS);
  await check("Assign: fewer active tickets wins (r1: 0 active, r2: 1)", async () => {
    const r = await recommendAgent("REFUND");
    const byId = Object.fromEntries(r.candidates.map((c) => [String(c.agentId), c]));
    return {
      ok: sameId(r.agent?._id, r1._id) && r.workload === 0 && byId[r2._id].workload === 1 && r.score === 12 && byId[r2._id].score === 9,
      detail: JSON.stringify(r),
    };
  });
  await loadTicket(r1, ASSIGNED);
  await loadTicket(r1, "WAITING_FOR_CUSTOMER");
  await check("Assign: choice flips after r1 gets 2 active tickets (r1: 2, r2: 1)", async () => {
    const r = await recommendAgent("REFUND");
    return { ok: sameId(r.agent?._id, r2._id) && r.workload === 1, detail: JSON.stringify(r) };
  });
  await check("Assign: candidates sorted by score with reason text", async () => {
    const r = await recommendAgent("REFUND");
    return {
      ok: r.candidates.length === 2 && r.candidates[0].score >= r.candidates[1].score && /Supports REFUND/.test(r.reason),
      detail: JSON.stringify(r),
    };
  });
  await check("Assign: specialist bonus beats an older generalist when workloads are equal", async () => {
    const r = await recommendAgent("ACCOUNT"); // acct (specialist, 12) vs gen (3 categories, 10)
    return { ok: sameId(r.agent?._id, acct._id), detail: JSON.stringify(r.candidates) };
  });
  const acctLoad = await loadTicket(acct, IN_PROGRESS, "ACCOUNT");
  await check("Assign: one active ticket outweighs the specialist bonus", async () => {
    const r = await recommendAgent("ACCOUNT"); // acct 12-3=9 vs gen 10
    return { ok: sameId(r.agent?._id, gen._id), detail: JSON.stringify(r.candidates) };
  });
  await Ticket.deleteOne({ _id: acctLoad._id });

  // ================= Ticket creation =================
  const spec = await call("POST", "/tickets", T.c1, {
    title: "Order not confirmed",
    description: "My payment was deducted, but my order was not confirmed",
  });
  const specDoc = await Ticket.findById(spec.data?._id).lean();
  await check("Create: spec example stored as PAYMENT/HIGH, suggestions stored separately", () => ({
    ok:
      spec.status === 201 &&
      specDoc.category === "PAYMENT" && specDoc.suggestedCategory === "PAYMENT" &&
      specDoc.priority === "HIGH" && specDoc.suggestedPriority === "HIGH",
    detail: `${summary(spec)} | ${JSON.stringify(specDoc)}`,
  }));
  await check("Create: SLA deadlines from the final priority (HIGH 60 / 1440)", () => ({
    ok: minutesBetween(specDoc.createdAt, specDoc.firstResponseDeadline) === 60 && minutesBetween(specDoc.createdAt, specDoc.resolutionDeadline) === 1440,
    detail: JSON.stringify(specDoc),
  }));
  await check("Create: auto-assigned to the PAYMENT agent, status ASSIGNED", () =>
    ({ ok: sameId(specDoc.assignedAgentId, pay._id) && specDoc.status === ASSIGNED && specDoc.needsAttention === false, detail: JSON.stringify(specDoc) }));
  await check("Create: TICKET_ASSIGNED (system) and STATUS_CHANGED OPEN->ASSIGNED logged", async () => {
    const assigned = await logsFor(specDoc._id, A.TICKET_ASSIGNED);
    const status = await logsFor(specDoc._id, A.STATUS_CHANGED);
    return {
      ok:
        assigned.length === 1 && assigned[0].performedBy === null && sameId(assigned[0].newValue.agentId, pay._id) &&
        assigned[0].previousValue === null && status.length === 1 && status[0].previousValue === OPEN && status[0].newValue === ASSIGNED,
      detail: JSON.stringify({ assigned, status }),
    };
  });
  await check("Create: TICKET_CREATED log holds the classification details", async () => {
    const [log] = await logsFor(specDoc._id, A.TICKET_CREATED);
    const c = log?.newValue?.classification;
    return {
      ok: c?.suggestedCategory === "PAYMENT" && c.confidence === 1 && c.suggestedPriority === "HIGH" && c.matchedRules.includes("payment.deducted"),
      detail: JSON.stringify(log),
    };
  });
  await check("Create: customer response hides suggested*/needsAttention", () => ({ ok: noHiddenFields(spec.data), detail: summary(spec) }));

  const chosen = await call("POST", "/tickets", T.c1, {
    title: "Question",
    description: "What are your working hours?",
    category: "TECHNICAL",
    priority: "CRITICAL",
  });
  const chosenDoc = await Ticket.findById(chosen.data?._id).lean();
  await check("Create: customer category honoured, customer priority ignored", () => ({
    ok:
      chosen.status === 201 &&
      chosenDoc.category === "TECHNICAL" && chosenDoc.suggestedCategory === "GENERAL" &&
      chosenDoc.priority === "MEDIUM" && chosenDoc.priority === chosenDoc.suggestedPriority,
    detail: JSON.stringify(chosenDoc),
  }));
  await check("Create: ignored customer priority recorded as requestedPriority", async () => {
    const [log] = await logsFor(chosenDoc._id, A.TICKET_CREATED);
    return { ok: log?.newValue?.classification?.requestedPriority === "CRITICAL", detail: JSON.stringify(log) };
  });
  await check("Create: SLA uses the final MEDIUM priority (240 minutes), not CRITICAL", () =>
    minutesBetween(chosenDoc.createdAt, chosenDoc.firstResponseDeadline) === 240);

  const adminMade = await call("POST", "/tickets", T.admin, {
    title: "Website completely down",
    description: "Nothing loads at all",
    priority: "LOW",
    customerId: String(c1._id),
  });
  const adminDoc = await Ticket.findById(adminMade.data?._id).lean();
  await check("Create: admin priority honoured, suggestion kept separately", () => ({
    ok:
      adminMade.status === 201 && adminDoc.priority === "LOW" && adminDoc.suggestedPriority === "CRITICAL" &&
      minutesBetween(adminDoc.createdAt, adminDoc.firstResponseDeadline) === 1440,
    detail: JSON.stringify(adminDoc),
  }));
  await check("Create: admin response includes the staff-only fields", () =>
    ({ ok: HIDDEN.every((f) => f in (adminMade.data ?? {})), detail: summary(adminMade) }));

  const gib = await call("POST", "/tickets", T.c1, { title: "asdkjh qwe", description: "zzxv plorb" });
  const gibDoc = await Ticket.findById(gib.data?._id).lean();
  await check("Create: low-confidence category -> GENERAL, needsAttention stays true after auto-assign", () => ({
    ok: gibDoc.category === "GENERAL" && sameId(gibDoc.assignedAgentId, gen._id) && gibDoc.needsAttention === true,
    detail: JSON.stringify(gibDoc),
  }));
  await check("Create: low confidence logged as NEEDS_ATTENTION_FLAGGED", async () => {
    const logs = await logsFor(gibDoc._id, A.NEEDS_ATTENTION_FLAGGED);
    return { ok: logs.length === 1 && logs[0].newValue.reason === "Low-confidence classification", detail: JSON.stringify(logs) };
  });
  const crit = await call("POST", "/tickets", T.c1, { title: "Website completely down", description: "Nothing loads, the site is down for everyone" });
  const critDoc = await Ticket.findById(crit.data?._id).lean();
  await check("Create: customer ticket made CRITICAL by its text is flagged for an admin, keeps CRITICAL SLA", async () => {
    const logs = await logsFor(critDoc._id, A.NEEDS_ATTENTION_FLAGGED);
    return {
      ok:
        critDoc.priority === "CRITICAL" && critDoc.needsAttention === true && sameId(critDoc.assignedAgentId, gen._id) &&
        minutesBetween(critDoc.createdAt, critDoc.firstResponseDeadline) === 15 &&
        logs.length === 1 && /CRITICAL priority from ticket text/.test(logs[0].newValue.reason),
      detail: `${JSON.stringify(critDoc)} | ${JSON.stringify(logs)}`,
    };
  });
  await check("Create: admin-set CRITICAL is not flagged", async () => {
    const r = await call("POST", "/tickets", T.admin, { title: "Outage", description: "Service down", priority: "CRITICAL", customerId: String(c1._id) });
    const d = await Ticket.findById(r.data?._id).lean();
    return { ok: d.priority === "CRITICAL" && d.needsAttention === false, detail: JSON.stringify(d) };
  });

  const gibChosen = await call("POST", "/tickets", T.c1, { title: "asdkjh qwe", description: "zzxv plorb", category: "GENERAL" });
  await check("Create: customer-chosen category is not flagged even if text is unclear", async () => {
    const d = await Ticket.findById(gibChosen.data?._id).lean();
    return { ok: d.needsAttention === false && (await logsFor(d._id, A.NEEDS_ATTENTION_FLAGGED)).length === 0, detail: JSON.stringify(d) };
  });

  const deliv = await call("POST", "/tickets", T.c1, { title: "Late order", description: "My order has not been delivered after 10 days" });
  const delivDoc = await Ticket.findById(deliv.data?._id).lean();
  await check("Create: no eligible agent -> OPEN, unassigned, needsAttention true", () => ({
    ok: delivDoc.category === "DELIVERY" && delivDoc.status === OPEN && delivDoc.assignedAgentId === null && delivDoc.needsAttention === true,
    detail: JSON.stringify(delivDoc),
  }));
  await check("Create: no eligible agent logged as NEEDS_ATTENTION_FLAGGED with the reason", async () => {
    const logs = await logsFor(delivDoc._id, A.NEEDS_ATTENTION_FLAGGED);
    return { ok: logs.length === 1 && /No available agent supports DELIVERY/.test(logs[0].newValue.reason), detail: JSON.stringify(logs) };
  });

  // ---------- Hidden fields for customers everywhere ----------
  await check("Hidden: customer list hides suggested*/needsAttention", async () => {
    const r = await call("GET", "/tickets", T.c1);
    return { ok: r.status === 200 && r.data.items.length > 0 && r.data.items.every(noHiddenFields), detail: summary(r) };
  });
  await check("Hidden: customer detail hides them", async () => {
    const r = await call("GET", `/tickets/${delivDoc._id}`, T.c1);
    return { ok: r.status === 200 && noHiddenFields(r.data), detail: summary(r) };
  });
  await check("Hidden: customer update response hides them", async () => {
    const r = await call("PATCH", `/tickets/${delivDoc._id}`, T.c1, { title: "Late order - 10 days" });
    return { ok: r.status === 200 && noHiddenFields(r.data), detail: summary(r) };
  });
  await check("Hidden: customer activity has no flags and no classification details", async () => {
    const r = await call("GET", `/tickets/${delivDoc._id}/activity`, T.c1);
    const created = r.data?.find((e) => e.action === A.TICKET_CREATED);
    return {
      ok:
        r.status === 200 && !r.data.some((e) => e.action === A.NEEDS_ATTENTION_FLAGGED) &&
        created && !("classification" in (created.newValue ?? {})) && created.newValue.category === "DELIVERY" &&
        !r.text.includes("classification") && !r.text.includes("needsAttention"),
      detail: summary(r),
    };
  });
  await check("Hidden: admin activity still shows flags and classification", async () => {
    const r = await call("GET", `/tickets/${delivDoc._id}/activity`, T.admin);
    const created = r.data?.find((e) => e.action === A.TICKET_CREATED);
    return { ok: r.data?.some((e) => e.action === A.NEEDS_ATTENTION_FLAGGED) && !!created?.newValue?.classification, detail: summary(r) };
  });

  // ================= classify-preview =================
  await check("Preview: customer gets only the category suggestion (no priority, reasons or keywords)", async () => {
    const r = await call("POST", "/tickets/classify-preview", T.c1, { title: "Order problem", description: "My payment was deducted, but my order was not confirmed" });
    const keys = Object.keys(r.data ?? {}).sort().join(",");
    return {
      ok: r.status === 200 && keys === "confidence,lowConfidence,suggestedCategory" && r.data.suggestedCategory === "PAYMENT",
      detail: summary(r),
    };
  });
  await check("Preview: admin gets category + priority with reasons", async () => {
    const r = await call("POST", "/tickets/classify-preview", T.admin, { title: "Order problem", description: "My payment was deducted, but my order was not confirmed" });
    return expect(
      r,
      200,
      r.data?.suggestedCategory === "PAYMENT" && r.data.suggestedPriority === "HIGH" && r.data.priorityReason &&
        r.data.matchedRules.length > 0 && r.data.matchedConditions.length > 0 && typeof r.data.confidence === "number"
    );
  });
  await check("Preview: saves nothing", async () => {
    const before = [await Ticket.countDocuments(), await ActivityLog.countDocuments(), (await Counter.findById("ticket").lean())?.seq];
    await call("POST", "/tickets/classify-preview", T.admin, { title: "Refund", description: "I want my money back" });
    const after = [await Ticket.countDocuments(), await ActivityLog.countDocuments(), (await Counter.findById("ticket").lean())?.seq];
    return { ok: JSON.stringify(before) === JSON.stringify(after), detail: `${before} -> ${after}` };
  });
  await check("Preview: agent gets 403", async () =>
    expect(await call("POST", "/tickets/classify-preview", T.r1, { title: "x", description: "y" }), 403));
  await check("Preview: missing title gets 400 errors[title]", async () => {
    const r = await call("POST", "/tickets/classify-preview", T.c1, { description: "y" });
    return { ok: fieldError(r, "title"), detail: summary(r) };
  });

  // ---------- Rate limit: 60 previews per customer per 15 minutes ----------
  const cp = await mk("Pia Preview", "cp@example.test", ROLES.CUSTOMER);
  const cpToken = signToken(cp);
  const preview = (token) => call("POST", "/tickets/classify-preview", token, { title: "Refund", description: "I want my money back" });
  const previewStatuses = [];
  for (let i = 0; i < 60; i++) previewStatuses.push((await preview(cpToken)).status);
  await check("Rate limit: a customer's first 60 previews succeed", () => ({
    ok: previewStatuses.every((s) => s === 200),
    detail: previewStatuses.join(","),
  }));
  await check("Rate limit: the 61st preview gets 429 JSON", async () => {
    const r = await preview(cpToken);
    return {
      ok: r.status === 429 && r.body?.success === false && r.body.message === "Too many classification previews, please try again in 15 minutes",
      detail: summary(r),
    };
  });
  await check("Rate limit: another customer's previews are unaffected", async () => expect(await preview(T.c1), 200));
  await check("Rate limit: previews have their own budget, the limited customer can still create a ticket", async () =>
    expect(await call("POST", "/tickets", cpToken, { title: "After previews", description: "Still allowed to create" }), 201));
  await check("Rate limit: admins are exempt from the preview limit (61 previews)", async () => {
    const adminStatuses = [];
    for (let i = 0; i < 61; i++) adminStatuses.push((await preview(T.admin)).status);
    return { ok: adminStatuses.every((s) => s === 200), detail: adminStatuses.filter((s) => s !== 200).join(",") };
  });

  // ================= recommend-assignment =================
  await check("Recommend: read-only; returns candidates and leaves the ticket untouched", async () => {
    const before = JSON.stringify(await Ticket.findById(specDoc._id).lean());
    const logsBefore = await ActivityLog.countDocuments();
    const r = await call("POST", `/tickets/${specDoc._id}/recommend-assignment`, T.admin);
    const after = JSON.stringify(await Ticket.findById(specDoc._id).lean());
    return expect(
      r,
      200,
      before === after && (await ActivityLog.countDocuments()) === logsBefore &&
        sameId(r.data?.recommendation?.agent?._id, pay._id) && r.data.candidates.length === 1 && r.data.category === "PAYMENT"
    );
  });
  await check("Recommend: no eligible agent -> recommendation null with reason", async () => {
    const r = await call("POST", `/tickets/${delivDoc._id}/recommend-assignment`, T.admin);
    return expect(r, 200, r.data?.recommendation === null && /No available agent/.test(r.data.reason) && r.data.candidates.length === 0);
  });
  await check("Recommend: customer and agent get 403", async () => {
    const a = await call("POST", `/tickets/${specDoc._id}/recommend-assignment`, T.c1);
    const b = await call("POST", `/tickets/${specDoc._id}/recommend-assignment`, T.r1);
    return { ok: a.status === 403 && b.status === 403, detail: `${summary(a)} | ${summary(b)}` };
  });

  // ================= assign =================
  const assign = (ticket, body, token = T.admin) => call("POST", `/tickets/${ticket._id}/assign`, token, body);

  await check("Assign: customer and agent get 403", async () => {
    const a = await assign(delivDoc, { agentId: String(dBusy._id) }, T.c1);
    const b = await assign(delivDoc, { agentId: String(dBusy._id) }, T.r1);
    return { ok: a.status === 403 && b.status === 403, detail: `${summary(a)} | ${summary(b)}` };
  });
  await check("Assign: no body and no eligible agent -> 400, ticket unchanged", async () => {
    const r = await assign(delivDoc);
    const d = await Ticket.findById(delivDoc._id).lean();
    return { ok: r.status === 400 && /No eligible agent/.test(r.body?.message) && d.assignedAgentId === null && d.status === OPEN, detail: summary(r) };
  });
  for (const [label, who] of [["a customer", c1], ["an OFFLINE agent", dOffline], ["an inactive agent", dInactive]]) {
    await check(`Assign: to ${label} -> 400 errors[agentId]`, async () => {
      const r = await assign(delivDoc, { agentId: String(who._id) });
      return { ok: fieldError(r, "agentId"), detail: summary(r) };
    });
  }
  await check("Assign: unknown agentId -> 400, malformed agentId -> 400", async () => {
    const a = await assign(delivDoc, { agentId: String(new mongoose.Types.ObjectId()) });
    const b = await assign(delivDoc, { agentId: "nope" });
    return { ok: fieldError(a, "agentId") && fieldError(b, "agentId"), detail: `${summary(a)} | ${summary(b)}` };
  });
  await check("Assign: manual override to a BUSY agent works, OPEN -> ASSIGNED, clears needsAttention", async () => {
    const r = await assign(delivDoc, { agentId: String(dBusy._id) });
    const d = await Ticket.findById(delivDoc._id).lean();
    return expect(r, 200, sameId(d.assignedAgentId, dBusy._id) && d.status === ASSIGNED && d.needsAttention === false);
  });
  await check("Assign: TICKET_ASSIGNED logged by the admin with the new agent", async () => {
    const logs = await logsFor(delivDoc._id, A.TICKET_ASSIGNED);
    return {
      ok: logs.length === 1 && sameId(logs[0].performedBy, admin._id) && logs[0].previousValue === null && sameId(logs[0].newValue.agentId, dBusy._id) &&
        /manual override \(agent is BUSY/.test(logs[0].newValue.reason) && logs[0].description === "Assigned to Dina Busy",
      detail: JSON.stringify(logs),
    };
  });
  await check("Assign: same agent again -> 400", async () => expect(await assign(delivDoc, { agentId: String(dBusy._id) }), 400));
  await check("Assign: reassign logs TICKET_REASSIGNED with previous and new agent, status kept", async () => {
    const r = await assign(delivDoc, { agentId: String(pay._id) });
    const logs = await logsFor(delivDoc._id, A.TICKET_REASSIGNED);
    const d = await Ticket.findById(delivDoc._id).lean();
    return expect(
      r,
      200,
      d.status === ASSIGNED && sameId(d.assignedAgentId, pay._id) && logs.length === 1 &&
        sameId(logs[0].previousValue.agentId, dBusy._id) && logs[0].previousValue.name === "Dina Busy" && sameId(logs[0].newValue.agentId, pay._id)
    );
  });
  await check("Hidden: customer activity shows assignments but not the internal reasons", async () => {
    const r = await call("GET", `/tickets/${delivDoc._id}/activity`, T.c1);
    const assigns = (r.data ?? []).filter((e) => e.action === A.TICKET_ASSIGNED || e.action === A.TICKET_REASSIGNED);
    return {
      ok:
        r.status === 200 && assigns.length === 2 && assigns.every((e) => e.newValue?.name && !("reason" in e.newValue)) &&
        // Reason phrases only; the agent's own name ("Dina Busy") is meant to be visible.
        !/manual override|agent is BUSY|does not list|active ticket|highest score|eligible agent/.test(r.text),
      detail: summary(r),
    };
  });
  await check("Hidden: admin activity keeps the assignment reasons", async () => {
    const r = await call("GET", `/tickets/${delivDoc._id}/activity`, T.admin);
    const assigns = (r.data ?? []).filter((e) => e.action === A.TICKET_ASSIGNED || e.action === A.TICKET_REASSIGNED);
    return { ok: assigns.length === 2 && assigns.every((e) => typeof e.newValue?.reason === "string"), detail: summary(r) };
  });
  await check("Hidden: auto-assignment reason (workload/score) hidden from the customer", async () => {
    const r = await call("GET", `/tickets/${specDoc._id}/activity`, T.c1);
    const a = r.data?.find((e) => e.action === A.TICKET_ASSIGNED);
    return { ok: a && !("reason" in a.newValue) && !/active ticket|score/i.test(r.text), detail: summary(r) };
  });

  await check("Assign: no body uses the recommendation", async () => {
    await Ticket.updateOne({ _id: specDoc._id }, { $set: { assignedAgentId: null, status: OPEN } });
    const r = await assign(specDoc);
    const d = await Ticket.findById(specDoc._id).lean();
    return expect(r, 200, sameId(d.assignedAgentId, pay._id) && d.status === ASSIGNED);
  });
  await check("Hidden: admin ticket detail still includes the staff-only fields", async () => {
    const r = await call("GET", `/tickets/${specDoc._id}`, T.admin);
    return { ok: HIDDEN.every((f) => f in (r.data ?? {})), detail: summary(r) };
  });
  for (const status of [RESOLVED, CLOSED]) {
    await check(`Assign: ${status} ticket -> 400`, async () => {
      await Ticket.updateOne({ _id: chosenDoc._id }, { $set: { status } });
      const r = await assign(chosenDoc, { agentId: String(pay._id) });
      return { ok: r.status === 400 && new RegExp(status).test(r.body?.message), detail: summary(r) };
    });
  }

  await check("Assign: two concurrent assigns -> one 200, one 409, one TICKET_ASSIGNED log", async () => {
    await Ticket.updateOne({ _id: adminDoc._id }, { $set: { assignedAgentId: null, status: OPEN } });
    await ActivityLog.deleteMany({ ticketId: adminDoc._id, action: { $in: [A.TICKET_ASSIGNED, A.TICKET_REASSIGNED] } });
    // Barrier: hold each write until both requests have read the ticket, so they truly race.
    const orig = Ticket.findOneAndUpdate.bind(Ticket);
    let arrived = 0;
    let release;
    const bothArrived = new Promise((resolve) => (release = resolve));
    Ticket.findOneAndUpdate = async (...args) => {
      arrived += 1;
      if (arrived === 2) release();
      await bothArrived;
      return orig(...args);
    };
    try {
      const [a, b] = await Promise.all([
        assign(adminDoc, { agentId: String(gen._id) }),
        assign(adminDoc, { agentId: String(pay._id) }),
      ]);
      const statuses = [a.status, b.status].sort().join(",");
      const logs = await ActivityLog.countDocuments({ ticketId: adminDoc._id, action: { $in: [A.TICKET_ASSIGNED, A.TICKET_REASSIGNED] } });
      const winner = a.status === 200 ? gen : pay;
      const d = await Ticket.findById(adminDoc._id).lean();
      return {
        ok: statuses === "200,409" && logs === 1 && sameId(d.assignedAgentId, winner._id),
        detail: `${summary(a)} | ${summary(b)} | logs=${logs}`,
      };
    } finally {
      Ticket.findOneAndUpdate = orig;
    }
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
