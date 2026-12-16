import mongoose from "mongoose";
import { Ticket, User } from "../models/index.js";
import { ROLES, STATUSES, CATEGORIES, PRIORITIES, CHANNELS, values } from "../utils/constants.js";
import { ACTIVE_STATUSES } from "./assignment.service.js";

// ============================================================================================
// Metric definitions (SPEC 4.9, 8.6). All numbers are computed by MongoDB aggregation at query
// time; nothing here is stored, so SLA breach can never go stale.
//
//   open            status OPEN or ASSIGNED (not being worked on yet)
//   inProgress      status IN_PROGRESS or WAITING_FOR_CUSTOMER
//   resolved        status RESOLVED
//   closed          status CLOSED
//   active          status ASSIGNED, IN_PROGRESS or WAITING_FOR_CUSTOMER (same as agent workload
//                   in assignment.service.js)
//   overdue         not RESOLVED/CLOSED, and either no first response with the first-response
//                   deadline passed, or the resolution deadline passed (same rule as getSlaState)
//   needsAttention  needsAttention flag set and not RESOLVED/CLOSED
//   avgFirstResponseMinutes  mean of (firstResponseAt - createdAt) over tickets that HAVE a first
//                   response; tickets still waiting are not counted (they show up in overdue / SLA
//                   pending instead). null when no ticket qualifies.
//   avgResolutionMinutes     mean of (resolvedAt - createdAt) over tickets with resolvedAt.
//
// SLA outcome of one ticket, per target (first response / resolution):
//   met       achieved at or before the deadline
//   breached  achieved after the deadline, OR not achieved while the ticket is still open and the
//             deadline has passed
//   pending   not achieved, ticket still open, deadline not passed yet
//   (tickets closed without ever reaching the target are left out of all three)
//   metPercent = met / (met + breached) * 100, null when both are 0.
//
// Scope: ADMIN sees every ticket; AGENT only tickets assigned to them. Customers are refused at
// the route. Optional ?from=&to= filter on createdAt; a date-only `to` includes that whole day.
// ============================================================================================

const MINUTE = 60 * 1000;
const DONE = [STATUSES.RESOLVED, STATUSES.CLOSED];

const round1 = (n) => (n === null || n === undefined ? null : Math.round(n * 10) / 10);
const toMinutes = (ms) => (ms === null || ms === undefined ? null : round1(ms / MINUTE));
const percent = (met, breached) => (met + breached === 0 ? null : round1((met / (met + breached)) * 100));

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

// Base $match for a viewer and an optional createdAt range (strings already validated).
export function buildMatch(user, { from, to } = {}, extra = {}) {
  const match = { ...extra };
  if (user.role === ROLES.AGENT) match.assignedAgentId = user._id;
  if (from || to) {
    match.createdAt = {};
    if (from) match.createdAt.$gte = new Date(from);
    if (to) {
      if (DATE_ONLY.test(to)) match.createdAt.$lt = new Date(new Date(to).getTime() + 24 * 60 * MINUTE);
      else match.createdAt.$lte = new Date(to);
    }
  }
  return match;
}

// ---------- Aggregation expression helpers ----------

const has = (field) => ({ $ne: [{ $ifNull: [`$${field}`, null] }, null] });
const missing = (field) => ({ $eq: [{ $ifNull: [`$${field}`, null] }, null] });
const notDone = { $not: [{ $in: ["$status", DONE] }] };
const count = (cond) => ({ $sum: { $cond: [cond, 1, 0] } });

function slaOutcomeExprs(now) {
  const target = (achievedAt, deadline) => ({
    met: { $and: [has(achievedAt), { $lte: [`$${achievedAt}`, `$${deadline}`] }] },
    breached: {
      $or: [
        { $and: [has(achievedAt), { $gt: [`$${achievedAt}`, `$${deadline}`] }] },
        { $and: [missing(achievedAt), notDone, has(deadline), { $lt: [`$${deadline}`, now] }] },
      ],
    },
    pending: { $and: [missing(achievedAt), notDone, { $gte: [`$${deadline}`, now] }] },
  });
  return {
    firstResponse: target("firstResponseAt", "firstResponseDeadline"),
    resolution: target("resolvedAt", "resolutionDeadline"),
  };
}

function overdueExpr(now) {
  return {
    $and: [
      notDone,
      {
        $or: [
          { $and: [missing("firstResponseAt"), has("firstResponseDeadline"), { $lt: ["$firstResponseDeadline", now] }] },
          { $and: [has("resolutionDeadline"), { $lt: ["$resolutionDeadline", now] }] },
        ],
      },
    ],
  };
}

const durationOr = (endField) => ({
  $cond: [has(endField), { $subtract: [`$${endField}`, "$createdAt"] }, null],
});

// ---------- Overview ----------

export async function getOverview(user, range = {}, now = new Date(), extraMatch = {}) {
  const [row] = await Ticket.aggregate([
    { $match: buildMatch(user, range, extraMatch) },
    {
      $group: {
        _id: null,
        total: { $sum: 1 },
        open: count({ $in: ["$status", [STATUSES.OPEN, STATUSES.ASSIGNED]] }),
        inProgress: count({ $in: ["$status", [STATUSES.IN_PROGRESS, STATUSES.WAITING_FOR_CUSTOMER]] }),
        resolved: count({ $eq: ["$status", STATUSES.RESOLVED] }),
        closed: count({ $eq: ["$status", STATUSES.CLOSED] }),
        active: count({ $in: ["$status", ACTIVE_STATUSES] }),
        overdue: count(overdueExpr(now)),
        needsAttention: count({ $and: [{ $eq: ["$needsAttention", true] }, notDone] }),
        avgFirstResponseMs: { $avg: durationOr("firstResponseAt") },
        avgResolutionMs: { $avg: durationOr("resolvedAt") },
        ...Object.fromEntries(values(STATUSES).map((s) => [`status_${s}`, count({ $eq: ["$status", s] })])),
      },
    },
  ]);

  const r = row ?? {};
  return {
    total: r.total ?? 0,
    open: r.open ?? 0,
    inProgress: r.inProgress ?? 0,
    resolved: r.resolved ?? 0,
    closed: r.closed ?? 0,
    active: r.active ?? 0,
    overdue: r.overdue ?? 0,
    needsAttention: r.needsAttention ?? 0,
    avgFirstResponseMinutes: toMinutes(r.avgFirstResponseMs),
    avgResolutionMinutes: toMinutes(r.avgResolutionMs),
    byStatus: Object.fromEntries(values(STATUSES).map((s) => [s, r[`status_${s}`] ?? 0])),
  };
}

// ---------- Counts by category / priority (every value present, zeros included) ----------

// `fallback`: value counted for documents without the field (tickets created before channels
// existed were all web tickets).
async function countBy(field, allValues, user, range, fallback = null) {
  const rows = await Ticket.aggregate([
    { $match: buildMatch(user, range) },
    { $group: { _id: { $ifNull: [`$${field}`, fallback] }, count: { $sum: 1 } } },
  ]);
  const counts = new Map(rows.map((r) => [r._id, r.count]));
  return allValues.map((value) => ({ [field]: value, count: counts.get(value) ?? 0 }));
}

export const getTicketsByCategory = (user, range) => countBy("category", values(CATEGORIES), user, range);
export const getTicketsByPriority = (user, range) => countBy("priority", values(PRIORITIES), user, range);
export const getTicketsByChannel = (user, range) => countBy("channel", values(CHANNELS), user, range, CHANNELS.WEB);

// ---------- SLA performance ----------

function slaGroupFields(now) {
  const sla = slaOutcomeExprs(now);
  return {
    frMet: count(sla.firstResponse.met),
    frBreached: count(sla.firstResponse.breached),
    frPending: count(sla.firstResponse.pending),
    resMet: count(sla.resolution.met),
    resBreached: count(sla.resolution.breached),
    resPending: count(sla.resolution.pending),
  };
}

function slaBlock(r = {}) {
  const fr = { met: r.frMet ?? 0, breached: r.frBreached ?? 0, pending: r.frPending ?? 0 };
  const res = { met: r.resMet ?? 0, breached: r.resBreached ?? 0, pending: r.resPending ?? 0 };
  return {
    firstResponse: { ...fr, metPercent: percent(fr.met, fr.breached) },
    resolution: { ...res, metPercent: percent(res.met, res.breached) },
  };
}

export async function getSlaPerformance(user, range = {}, now = new Date()) {
  const rows = await Ticket.aggregate([
    { $match: buildMatch(user, range) },
    { $group: { _id: "$priority", tickets: { $sum: 1 }, ...slaGroupFields(now) } },
  ]);
  const byKey = new Map(rows.map((r) => [r._id, r]));

  const byPriority = values(PRIORITIES).map((priority) => ({
    priority,
    tickets: byKey.get(priority)?.tickets ?? 0,
    ...slaBlock(byKey.get(priority)),
  }));

  // Overall = sum of the per-priority counts.
  const sum = (key) => rows.reduce((acc, r) => acc + (r[key] ?? 0), 0);
  const overall = slaBlock(
    Object.fromEntries(["frMet", "frBreached", "frPending", "resMet", "resBreached", "resPending"].map((k) => [k, sum(k)]))
  );
  return { overall, byPriority };
}

// ---------- Agent performance ----------

export async function getAgentPerformance(user, range = {}, now = new Date()) {
  const agentFilter = { role: ROLES.AGENT };
  if (user.role === ROLES.AGENT) agentFilter._id = user._id;
  const agents = await User.find(agentFilter)
    .select("name email supportedCategories availabilityStatus isActive createdAt")
    .sort({ name: 1, _id: 1 })
    .lean();

  const rows = await Ticket.aggregate([
    { $match: buildMatch(user, range, { assignedAgentId: { $in: agents.map((a) => a._id) } }) },
    {
      $group: {
        _id: "$assignedAgentId",
        assigned: { $sum: 1 },
        active: count({ $in: ["$status", ACTIVE_STATUSES] }),
        resolved: count(has("resolvedAt")),
        overdue: count(overdueExpr(now)),
        avgFirstResponseMs: { $avg: durationOr("firstResponseAt") },
        avgResolutionMs: { $avg: durationOr("resolvedAt") },
        ...slaGroupFields(now),
      },
    },
  ]);
  const byAgent = new Map(rows.map((r) => [String(r._id), r]));

  return agents.map((agent) => {
    const r = byAgent.get(String(agent._id)) ?? {};
    const sla = slaBlock(r);
    return {
      agent: {
        _id: agent._id,
        name: agent.name,
        email: agent.email,
        supportedCategories: agent.supportedCategories,
        availabilityStatus: agent.availabilityStatus,
        isActive: agent.isActive,
      },
      assigned: r.assigned ?? 0,
      active: r.active ?? 0,
      resolved: r.resolved ?? 0,
      overdue: r.overdue ?? 0,
      avgFirstResponseMinutes: toMinutes(r.avgFirstResponseMs),
      avgResolutionMinutes: toMinutes(r.avgResolutionMs),
      firstResponseSlaMetPercent: sla.firstResponse.metPercent,
      resolutionSlaMetPercent: sla.resolution.metPercent,
    };
  });
}

// ---------- One agent's workload (GET /agents/:id/workload) ----------

export async function getAgentWorkload(agentId, now = new Date()) {
  const id = new mongoose.Types.ObjectId(String(agentId));
  // Scope as admin with an explicit agent filter, so this works for both admin and self views.
  const asAdmin = { role: ROLES.ADMIN };
  const overview = await getOverview(asAdmin, {}, now, { assignedAgentId: id });
  const resolvedLast7Days = await Ticket.countDocuments({
    assignedAgentId: id,
    resolvedAt: { $gte: new Date(now.getTime() - 7 * 24 * 60 * MINUTE) },
  });
  return {
    active: overview.active,
    byStatus: overview.byStatus,
    overdue: overview.overdue,
    needsAttention: overview.needsAttention,
    resolvedLast7Days,
    totalAssigned: overview.total,
    avgFirstResponseMinutes: overview.avgFirstResponseMinutes,
    avgResolutionMinutes: overview.avgResolutionMinutes,
  };
}
