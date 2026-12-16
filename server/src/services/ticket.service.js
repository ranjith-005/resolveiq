import { Ticket, Comment, ActivityLog, User, Order } from "../models/index.js";
import { ApiError } from "../utils/ApiError.js";
import {
  ROLES,
  STATUSES,
  PRIORITIES,
  VISIBILITY,
  CHANNELS,
  ACTIVITY_ACTIONS as A,
} from "../utils/constants.js";
import { calculateDeadlines, getSlaState, shouldRecalculateOnPriorityChange } from "./sla.service.js";
import { resolveTransition, allowedNextStatuses, SYSTEM_ACTOR } from "./ticketStatus.service.js";
import { scopeFilter, findAccessibleTicket } from "./ticketAccess.service.js";
import { logActivity } from "./activity.service.js";
import { classifyTicket } from "./classification.service.js";
import { recommendPriority } from "./priority.service.js";
import { recommendAgent } from "./assignment.service.js";
import { assignTicketToAgent, flagNeedsAttention } from "./ticketAssignment.service.js";

const { CUSTOMER, AGENT, ADMIN } = ROLES;

export const MAX_PAGE_SIZE = 50;
export const DEFAULT_PAGE_SIZE = 20;

const SORTS = Object.freeze({
  createdAt: { createdAt: 1, _id: 1 },
  "-createdAt": { createdAt: -1, _id: -1 },
  firstResponseDeadline: { firstResponseDeadline: 1, _id: 1 },
});

// Fields each role may send to PATCH /tickets/:id. Anything else is rejected with 400.
const EDITABLE_FIELDS = Object.freeze({
  [CUSTOMER]: ["title", "description", "status"],
  [AGENT]: ["status", "priority", "category"],
  [ADMIN]: ["status", "priority", "category"],
});

const PERSON_FIELDS = "name email";
const ORDER_FIELDS = "-__v -customerId";

// Internal triage data: staff only, never sent to customers.
const STAFF_ONLY_FIELDS = ["suggestedCategory", "suggestedPriority", "needsAttention"];

export function toTicketJSON(ticket, now = new Date(), viewer) {
  const json = typeof ticket.toJSON === "function" ? ticket.toJSON() : { ...ticket };
  delete json.__v;
  if (viewer?.role === CUSTOMER) {
    for (const field of STAFF_ONLY_FIELDS) delete json[field];
  }
  json.sla = getSlaState(json, now);
  return json;
}

function forbidden() {
  return new ApiError(403, "You do not have permission to perform this action");
}

// ---------- Create ----------

// POST /tickets (web form). Customers create for themselves; admins on behalf of a customer.
export async function createTicket(user, data) {
  if (user.role !== CUSTOMER && user.role !== ADMIN) throw forbidden();

  let customerId;
  if (user.role === CUSTOMER) {
    if (data.customerId !== undefined) {
      throw new ApiError(400, "Validation failed", [
        { field: "customerId", message: "Customers cannot set customerId" },
      ]);
    }
    customerId = user._id;
  } else {
    if (!data.customerId) {
      throw new ApiError(400, "Validation failed", [
        { field: "customerId", message: "customerId is required when an admin creates a ticket" },
      ]);
    }
    const customer = await User.exists({ _id: data.customerId, role: CUSTOMER, isActive: true });
    if (!customer) {
      throw new ApiError(400, "Validation failed", [
        { field: "customerId", message: "customerId must be an active customer" },
      ]);
    }
    customerId = customer._id;
  }

  // The order must be the customer's own. Same 400 whether it doesn't exist or belongs to someone
  // else, so order ids can't be probed.
  let orderId = null;
  if (data.orderId) {
    const order = await Order.exists({ _id: data.orderId, customerId });
    if (!order) {
      throw new ApiError(400, "Validation failed", [
        { field: "orderId", message: "orderId must be one of the customer's orders" },
      ]);
    }
    orderId = order._id;
  }

  const ticket = await openTicket({
    actor: user,
    customerId,
    title: data.title,
    description: data.description,
    category: data.category,
    // Customers never set priority (and with it the SLA); their wish is only logged.
    priority: user.role === ADMIN ? data.priority : undefined,
    requestedPriority: user.role === CUSTOMER ? data.priority : undefined,
    channel: CHANNELS.WEB,
    orderId,
    createdDescription:
      user.role === ADMIN ? `Ticket created by ${user.name} on behalf of the customer` : "Ticket created",
  });
  return toTicketJSON(ticket, new Date(), user);
}

// Every way a ticket is opened goes through here: the web form, inbound email and proactive
// outreach. One pipeline, so every channel gets the same classification, priority, SLA,
// activity log and auto-assignment.
//   actor        the customer or admin who raised it, or SYSTEM_ACTOR (proactive outreach)
//   category     final category if the caller decided it, otherwise the classifier's suggestion
//   priority     final priority if the caller decided it (admin, outreach rule), otherwise the
//                rule-based recommendation
// Returns the saved ticket document.
export async function openTicket({
  actor,
  customerId,
  title,
  description,
  category: chosenCategory,
  priority: chosenPriority,
  requestedPriority,
  channel = CHANNELS.WEB,
  orderId = null,
  createdDescription = "Ticket created",
}) {
  // Suggestions are always computed and stored; the final values are kept separately (SPEC 4.4).
  const classification = await classifyTicket({ title, description });
  const categoryFromSuggestion = chosenCategory === undefined;
  const category = chosenCategory ?? classification.category;
  const priorityRec = recommendPriority({ description: `${title}\n${description}`, category });
  const priority = chosenPriority ?? priorityRec.priority;
  // Reasons an admin should look at this ticket even if it gets auto-assigned.
  const attentionReasons = [];
  if (categoryFromSuggestion && classification.lowConfidence) {
    attentionReasons.push("Low-confidence classification");
  }
  // Customers can't pick priority, but their wording decides it; a customer ticket that reaches
  // CRITICAL from its text alone is confirmed by an admin (it keeps the CRITICAL SLA meanwhile).
  if (actor.role === CUSTOMER && priority === PRIORITIES.CRITICAL) {
    attentionReasons.push("CRITICAL priority from ticket text, please confirm");
  }
  const needsAttention = attentionReasons.length > 0;

  const now = new Date();
  const deadlines = await calculateDeadlines(priority, now); // SLA from the FINAL priority
  let ticket = await Ticket.create({
    title,
    description,
    category,
    suggestedCategory: classification.category,
    priority,
    suggestedPriority: priorityRec.priority,
    customerId,
    needsAttention,
    channel,
    orderId,
    ...deadlines,
    createdAt: now,
  });

  await logActivity({
    ticketId: ticket._id,
    performedBy: actor._id ?? null,
    action: A.TICKET_CREATED,
    newValue: {
      category,
      priority,
      channel,
      // Staff-only detail; removed from customers' activity view.
      classification: {
        suggestedCategory: classification.category,
        confidence: classification.confidence,
        lowConfidence: classification.lowConfidence,
        matchedRules: classification.matchedRules.map((r) => r.id),
        suggestedPriority: priorityRec.priority,
        priorityReason: priorityRec.reason,
        ...(requestedPriority ? { requestedPriority } : {}),
      },
    },
    description: createdDescription,
  });

  for (const reason of attentionReasons) {
    await flagNeedsAttention(ticket, SYSTEM_ACTOR, reason);
  }

  // Auto-assignment (SPEC 4.5). No suitable agent: stays OPEN/unassigned and is flagged.
  const recommendation = await recommendAgent(category);
  if (recommendation.agent) {
    ticket = await assignTicketToAgent(ticket, recommendation.agent, SYSTEM_ACTOR, recommendation.reason, {
      needsAttention, // assignment normally clears the flag; keep it if a reason above applies
    });
  } else {
    await flagNeedsAttention(ticket, SYSTEM_ACTOR, recommendation.reason);
  }

  return Ticket.findById(ticket._id);
}

// ---------- Classification preview (saves nothing) ----------

export async function previewClassification(user, { title, description }) {
  if (user.role !== CUSTOMER && user.role !== ADMIN) throw forbidden();
  const classification = await classifyTicket({ title, description });
  // Customers only get the category suggestion (enough to pre-fill the form). Priority, reasons
  // and matched keywords would show them which words raise their priority and SLA.
  if (user.role === CUSTOMER) {
    return {
      suggestedCategory: classification.category,
      confidence: classification.confidence,
      lowConfidence: classification.lowConfidence,
    };
  }
  const priorityRec = recommendPriority({ description: `${title}\n${description}`, category: classification.category });
  return {
    suggestedCategory: classification.category,
    confidence: classification.confidence,
    lowConfidence: classification.lowConfidence,
    matchedRules: classification.matchedRules,
    suggestedPriority: priorityRec.priority,
    priorityReason: priorityRec.reason,
    matchedConditions: priorityRec.matchedConditions,
  };
}

// ---------- Read ----------

export async function listTickets(user, query) {
  const page = query.page ?? 1;
  const limit = Math.min(query.limit ?? DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE);

  const filter = { ...scopeFilter(user) };
  for (const key of ["status", "category", "priority", "channel"]) {
    if (query[key]) filter[key] = query[key];
  }
  if (query.q) filter.$text = { $search: query.q };
  const now = new Date();
  const and = [];
  if (query.overdue) {
    // Not RESOLVED/CLOSED, and first response missing past its deadline or resolution deadline passed.
    and.push({ status: { $nin: [STATUSES.RESOLVED, STATUSES.CLOSED] } });
    and.push({
      $or: [
        { firstResponseAt: null, firstResponseDeadline: { $lt: now } },
        { resolutionDeadline: { $lt: now } },
      ],
    });
  }
  if (query.needsAttention) {
    // Triage flag is staff-only data.
    if (user.role === CUSTOMER) throw forbidden();
    and.push({ needsAttention: true, status: { $nin: [STATUSES.RESOLVED, STATUSES.CLOSED] } });
  }
  if (and.length) filter.$and = and;

  const sort = SORTS[query.sort ?? "-createdAt"];
  const [tickets, total] = await Promise.all([
    Ticket.find(filter).sort(sort).skip((page - 1) * limit).limit(limit),
    Ticket.countDocuments(filter),
  ]);

  return { items: tickets.map((t) => toTicketJSON(t, now, user)), page, limit, total };
}

export async function getTicket(user, id) {
  const ticket = await findAccessibleTicket(id, user);
  const now = new Date();
  // For the UI: the statuses this user can pick right now (same rules PATCH enforces).
  const allowedStatuses = allowedNextStatuses(ticket, user, now);
  await ticket.populate([
    { path: "customerId", select: PERSON_FIELDS },
    { path: "assignedAgentId", select: PERSON_FIELDS },
    // The linked order (always the ticket customer's own), so agents see payment and delivery
    // details without asking the customer.
    { path: "orderId", select: ORDER_FIELDS },
  ]);
  return { ...toTicketJSON(ticket, now, user), allowedStatuses };
}

// ---------- Update ----------

// `fields` are the keys the client sent; `data` holds the validated values.
export async function updateTicket(user, id, fields, data) {
  const allowed = EDITABLE_FIELDS[user.role];
  if (!allowed) throw forbidden();

  if (fields.length === 0) throw new ApiError(400, "No fields to update");
  const rejected = fields.filter((f) => !allowed.includes(f));
  if (rejected.length) {
    throw new ApiError(
      400,
      "Some fields cannot be changed",
      rejected.map((field) => ({ field, message: `${field} cannot be changed by ${user.role.toLowerCase()}s` }))
    );
  }

  const ticket = await findAccessibleTicket(id, user);
  const now = new Date();
  const set = {};
  const logs = [];
  let recalculated = false;
  const log = (action, previousValue, newValue, description) =>
    logs.push({ ticketId: ticket._id, performedBy: user._id, action, previousValue, newValue, description });

  // Customer content edits: only while the ticket is OPEN. (No activity action exists for text
  // edits, so they are not logged.)
  for (const field of ["title", "description"]) {
    if (data[field] === undefined) continue;
    if (ticket.status !== STATUSES.OPEN) {
      throw new ApiError(400, "Title and description can only be edited while the ticket is OPEN", [
        { field, message: `Ticket status is ${ticket.status}` },
      ]);
    }
    if (data[field] !== ticket[field]) set[field] = data[field];
  }

  if (data.priority !== undefined && data.priority !== ticket.priority) {
    set.priority = data.priority;
    let description = `Priority changed from ${ticket.priority} to ${data.priority}`;
    if (shouldRecalculateOnPriorityChange(ticket)) {
      Object.assign(set, await calculateDeadlines(data.priority, ticket.createdAt));
      recalculated = true;
      description += "; SLA deadlines recalculated";
    }
    log(A.PRIORITY_CHANGED, ticket.priority, data.priority, description);
  }

  if (data.category !== undefined && data.category !== ticket.category) {
    set.category = data.category;
    log(A.CATEGORY_CHANGED, ticket.category, data.category, `Category changed from ${ticket.category} to ${data.category}`);
  }

  if (data.status !== undefined) {
    const { to, isReopen } = resolveTransition(ticket, user, data.status, now);
    set.status = to;
    if (to === STATUSES.RESOLVED) set.resolvedAt = now;
    if (isReopen) {
      set.resolvedAt = null;
      log(A.TICKET_REOPENED, ticket.status, to, `Ticket reopened by ${user.name}`);
    } else {
      log(A.STATUS_CHANGED, ticket.status, to, `Status changed from ${ticket.status} to ${to}`);
    }
  }

  if (Object.keys(set).length === 0) return toTicketJSON(ticket, now, user);

  // The filter repeats what we validated against: the status, and (when deadlines are being
  // recalculated) that there is still no first response. If someone else changed the ticket in
  // the meantime, nothing is written and the client is told to reload.
  const guard = { _id: ticket._id, status: ticket.status, ...scopeFilter(user) };
  if (recalculated) guard.firstResponseAt = null;
  const updated = await Ticket.findOneAndUpdate(
    guard,
    { $set: set },
    { returnDocument: "after", runValidators: true }
  );
  if (!updated) throw new ApiError(409, "Ticket was modified, please reload and try again");

  for (const entry of logs) await logActivity(entry);
  return toTicketJSON(updated, now, user);
}

// ---------- Delete ----------

export async function deleteTicket(user, id) {
  if (user.role !== CUSTOMER && user.role !== ADMIN) throw forbidden();

  const ticket = await findAccessibleTicket(id, user);
  const filter = { _id: ticket._id };
  if (user.role === CUSTOMER) {
    if (ticket.status !== STATUSES.OPEN || ticket.assignedAgentId) {
      throw new ApiError(400, "Only open, unassigned tickets can be deleted");
    }
    Object.assign(filter, { customerId: user._id, status: STATUSES.OPEN, assignedAgentId: null });
  }

  // Ticket first: if a later step fails, the leftover comments/logs are unreachable by any route.
  const deleted = await Ticket.findOneAndDelete(filter);
  if (!deleted) throw new ApiError(409, "Ticket was modified, please reload and try again");
  await Comment.deleteMany({ ticketId: ticket._id });
  await ActivityLog.deleteMany({ ticketId: ticket._id });
}

// ---------- Activity ----------

export async function getActivity(user, id) {
  const ticket = await findAccessibleTicket(id, user);
  const isCustomer = user.role === CUSTOMER;
  const filter = { ticketId: ticket._id };
  if (isCustomer) {
    // Customers never see that an internal note exists, never see triage flags, and never get
    // the classification details (TICKET_CREATED) or assignment reasons (TICKET_ASSIGNED /
    // REASSIGNED). Filtered in the query itself.
    filter.$nor = [
      { action: A.COMMENT_ADDED, "newValue.visibility": VISIBILITY.INTERNAL },
      { action: A.NEEDS_ATTENTION_FLAGGED },
    ];
  }
  const query = ActivityLog.find(filter);
  if (isCustomer) query.select("-newValue.classification -newValue.reason");
  const entries = await query
    .sort({ createdAt: 1, _id: 1 })
    .populate("performedBy", "name role")
    .lean();
  return entries.map(({ __v, ...entry }) => entry);
}
