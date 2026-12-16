import { Ticket } from "../models/index.js";
import { CHANNELS, STATUSES } from "../utils/constants.js";
import { OUTREACH_RULES } from "../intelligence/rules.js";
import { SYSTEM_ACTOR } from "./ticketStatus.service.js";
import { openTicket } from "./ticket.service.js";

const DONE = [STATUSES.RESOLVED, STATUSES.CLOSED];

// Proactive outreach (see OUTREACH_RULES in intelligence/rules.js). Called after an order event
// has been saved. Opens at most one ticket, and only when the order has just moved INTO a
// problem state, so repeating the same event does nothing.
// Returns null (no rule matched) or { action: "TICKET_CREATED" | "SKIPPED", rule, ticketId?, reason? }.
export async function evaluateOutreach(order, previous, event = {}, customer, rules = OUTREACH_RULES) {
  const rule = rules.find((r) => order[r.field] === r.value && previous[r.field] !== r.value);
  if (!rule) return null;

  if (!customer || !customer.isActive) {
    return { action: "SKIPPED", rule: rule.id, reason: "Customer account is not active" };
  }
  // One conversation per order problem: if the customer (or an earlier event) already has an
  // unresolved ticket about this order, the team is on it; don't open a second one.
  const existing = await Ticket.findOne({ orderId: order._id, status: { $nin: DONE } }).select("ticketId");
  if (existing) {
    return {
      action: "SKIPPED",
      rule: rule.id,
      ticketId: existing.ticketId,
      reason: `Order already has an open ticket (${existing.ticketId})`,
    };
  }

  const ticket = await openTicket({
    actor: SYSTEM_ACTOR,
    customerId: order.customerId,
    title: rule.title(order, event),
    description: rule.description(order, event),
    category: rule.category,
    priority: rule.priority,
    channel: CHANNELS.SYSTEM,
    orderId: order._id,
    createdDescription: `Opened automatically: ${rule.field === "paymentStatus" ? "payment" : "delivery"} ${order[rule.field]} on order ${order.orderNumber} (proactive outreach)`,
  });
  return { action: "TICKET_CREATED", rule: rule.id, ticketId: ticket.ticketId };
}
