import { Ticket, Comment, ActivityLog, User } from "../models/index.js";
import { ApiError } from "../utils/ApiError.js";
import {
  ROLES,
  STATUSES,
  CATEGORIES,
  PRIORITIES,
  VISIBILITY,
  ACTIVITY_ACTIONS as A,
} from "../utils/constants.js";
import { calculateDeadlines, getSlaState, shouldRecalculateOnPriorityChange } from "./sla.service.js";
import { resolveTransition } from "./ticketStatus.service.js";
import { scopeFilter, findAccessibleTicket } from "./ticketAccess.service.js";
import { logActivity } from "./activity.service.js";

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

export function toTicketJSON(ticket, now = new Date()) {
  const json = typeof ticket.toJSON === "function" ? ticket.toJSON() : { ...ticket };
  delete json.__v;
  json.sla = getSlaState(json, now);
  return json;
}

function forbidden() {
  return new ApiError(403, "You do not have permission to perform this action");
}

// ---------- Create ----------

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

  // Stored as given for now; automatic classification comes in a later phase.
  const category = data.category ?? CATEGORIES.GENERAL;
  const priority = data.priority ?? PRIORITIES.MEDIUM;

  const now = new Date();
  const deadlines = await calculateDeadlines(priority, now);
  const ticket = await Ticket.create({
    title: data.title,
    description: data.description,
    category,
    priority,
    customerId,
    ...deadlines,
    createdAt: now,
  });

  await logActivity({
    ticketId: ticket._id,
    performedBy: user._id,
    action: A.TICKET_CREATED,
    newValue: { category, priority },
    description: user.role === ADMIN ? `Ticket created by ${user.name} on behalf of the customer` : "Ticket created",
  });

  return toTicketJSON(ticket, now);
}

// ---------- Read ----------

export async function listTickets(user, query) {
  const page = query.page ?? 1;
  const limit = Math.min(query.limit ?? DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE);

  const filter = { ...scopeFilter(user) };
  for (const key of ["status", "category", "priority"]) {
    if (query[key]) filter[key] = query[key];
  }
  if (query.q) filter.$text = { $search: query.q };

  const sort = SORTS[query.sort ?? "-createdAt"];
  const [tickets, total] = await Promise.all([
    Ticket.find(filter).sort(sort).skip((page - 1) * limit).limit(limit),
    Ticket.countDocuments(filter),
  ]);

  const now = new Date();
  return { items: tickets.map((t) => toTicketJSON(t, now)), page, limit, total };
}

export async function getTicket(user, id) {
  const ticket = await findAccessibleTicket(id, user);
  await ticket.populate([
    { path: "customerId", select: PERSON_FIELDS },
    { path: "assignedAgentId", select: PERSON_FIELDS },
  ]);
  return toTicketJSON(ticket);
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

  if (Object.keys(set).length === 0) return toTicketJSON(ticket, now);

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
  return toTicketJSON(updated, now);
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
  const filter = { ticketId: ticket._id };
  if (user.role === CUSTOMER) {
    // Customers never see that an internal note exists.
    filter.$nor = [{ action: A.COMMENT_ADDED, "newValue.visibility": VISIBILITY.INTERNAL }];
  }
  const entries = await ActivityLog.find(filter)
    .sort({ createdAt: 1, _id: 1 })
    .populate("performedBy", "name role")
    .lean();
  return entries.map(({ __v, ...entry }) => entry);
}
