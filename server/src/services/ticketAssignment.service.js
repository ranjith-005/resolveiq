import { Ticket, User } from "../models/index.js";
import { ApiError } from "../utils/ApiError.js";
import { ROLES, STATUSES, AVAILABILITY, ACTIVITY_ACTIONS as A } from "../utils/constants.js";
import { recommendAgent } from "./assignment.service.js";
import { resolveTransition } from "./ticketStatus.service.js";
import { findAccessibleTicket } from "./ticketAccess.service.js";
import { logActivity } from "./activity.service.js";

const UNASSIGNABLE = new Set([STATUSES.RESOLVED, STATUSES.CLOSED]);

const agentRef = (agent) => (agent ? { agentId: agent._id, name: agent.name } : null);

// Assigns (or reassigns) `ticket` to `agent` in ONE conditional write. The filter repeats the
// status and current assignee we read, so if anything changed in between (e.g. two admins assign
// at the same moment) nothing is written and the caller gets 409.
// `actor` is the admin, or SYSTEM_ACTOR for auto-assignment.
// Assigning clears needsAttention unless the caller says otherwise (a low-confidence category
// still needs an admin's eye after auto-assignment).
export async function assignTicketToAgent(ticket, agent, actor, reason, { needsAttention = false } = {}) {
  if (UNASSIGNABLE.has(ticket.status)) {
    throw new ApiError(400, `A ${ticket.status} ticket cannot be assigned`);
  }

  const set = { assignedAgentId: agent._id, needsAttention };
  let statusChanged = false;
  if (ticket.status === STATUSES.OPEN) {
    set.status = resolveTransition(ticket, actor, STATUSES.ASSIGNED, new Date(), "assignment").to;
    statusChanged = true;
  }

  const updated = await Ticket.findOneAndUpdate(
    { _id: ticket._id, status: ticket.status, assignedAgentId: ticket.assignedAgentId ?? null },
    { $set: set },
    { returnDocument: "after", runValidators: true }
  );
  if (!updated) throw new ApiError(409, "Ticket was modified, please reload and try again");

  const previous = ticket.assignedAgentId
    ? await User.findById(ticket.assignedAgentId).select("name").lean()
    : null;
  const isReassign = Boolean(ticket.assignedAgentId);

  // The reason holds internal staffing data (workload, availability, scores), so it goes in
  // newValue.reason, which customers' activity query projects out; the description stays neutral.
  await logActivity({
    ticketId: ticket._id,
    performedBy: actor._id ?? null,
    action: isReassign ? A.TICKET_REASSIGNED : A.TICKET_ASSIGNED,
    previousValue: isReassign ? { agentId: ticket.assignedAgentId, name: previous?.name ?? null } : null,
    newValue: { ...agentRef(agent), reason },
    description: `${isReassign ? "Reassigned" : "Assigned"} to ${agent.name}`,
  });
  if (statusChanged) {
    await logActivity({
      ticketId: ticket._id,
      performedBy: actor._id ?? null,
      action: A.STATUS_CHANGED,
      previousValue: STATUSES.OPEN,
      newValue: STATUSES.ASSIGNED,
      description: `Status changed from ${STATUSES.OPEN} to ${STATUSES.ASSIGNED}`,
    });
  }
  return updated;
}

export async function flagNeedsAttention(ticket, actor, reason) {
  await Ticket.updateOne({ _id: ticket._id }, { $set: { needsAttention: true } });
  await logActivity({
    ticketId: ticket._id,
    performedBy: actor._id ?? null,
    action: A.NEEDS_ATTENTION_FLAGGED,
    newValue: { reason },
    description: `Flagged for administrator attention: ${reason}`,
  });
}

function requireAdmin(user) {
  if (user.role !== ROLES.ADMIN) throw new ApiError(403, "You do not have permission to perform this action");
}

// POST /tickets/:id/recommend-assignment: read-only.
export async function recommendForTicket(user, id) {
  requireAdmin(user);
  const ticket = await findAccessibleTicket(id, user);
  const recommendation = await recommendAgent(ticket.category);
  return {
    ticketId: ticket.ticketId,
    category: ticket.category,
    currentAgentId: ticket.assignedAgentId ?? null,
    recommendation: recommendation.agent
      ? { agent: recommendation.agent, score: recommendation.score, workload: recommendation.workload, reason: recommendation.reason }
      : null,
    reason: recommendation.reason,
    candidates: recommendation.candidates,
  };
}

// POST /tickets/:id/assign: { agentId } = manual override, no body = use the recommendation.
export async function assignByAdmin(user, id, { agentId } = {}) {
  requireAdmin(user);
  const ticket = await findAccessibleTicket(id, user);
  if (UNASSIGNABLE.has(ticket.status)) {
    throw new ApiError(400, `A ${ticket.status} ticket cannot be assigned`);
  }

  let agent;
  let reason;
  if (agentId) {
    agent = await User.findById(agentId).select("name email role isActive availabilityStatus supportedCategories").lean();
    const invalid = (message) => new ApiError(400, "Validation failed", [{ field: "agentId", message }]);
    if (!agent || agent.role !== ROLES.AGENT) throw invalid("agentId must be an agent");
    if (!agent.isActive) throw invalid("Agent account is inactive");
    if (agent.availabilityStatus === AVAILABILITY.OFFLINE) throw invalid("Agent is OFFLINE");
    const notes = [];
    if (agent.availabilityStatus !== AVAILABILITY.AVAILABLE) notes.push(`agent is ${agent.availabilityStatus}`);
    if (!agent.supportedCategories.includes(ticket.category)) notes.push(`agent does not list ${ticket.category}`);
    reason = `manual override${notes.length ? ` (${notes.join(", ")})` : ""}`;
  } else {
    const recommendation = await recommendAgent(ticket.category);
    if (!recommendation.agent) throw new ApiError(400, `No eligible agent available: ${recommendation.reason}`);
    agent = recommendation.agent;
    reason = `recommended: ${recommendation.reason}`;
  }

  if (ticket.assignedAgentId && String(ticket.assignedAgentId) === String(agent._id)) {
    throw new ApiError(400, "Ticket is already assigned to this agent");
  }

  return assignTicketToAgent(ticket, agent, user, reason);
}
