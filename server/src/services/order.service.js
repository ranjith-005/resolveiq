import { Order, User } from "../models/index.js";
import { ApiError } from "../utils/ApiError.js";
import { ROLES } from "../utils/constants.js";
import { evaluateOutreach } from "./outreach.service.js";

const ORDER_NUMBER = /\bORD-\d+\b/i;
const MAX_ORDERS = 50;

export function toOrderJSON(order) {
  const json = typeof order.toJSON === "function" ? order.toJSON() : { ...order };
  delete json.__v;
  return json;
}

// GET /orders. Customers: their own orders (for the "which order?" picker on the ticket form).
// Admins: one customer's orders (?customerId=, when creating a ticket on their behalf) or the
// latest orders overall. Agents see orders only through the tickets assigned to them.
export async function listOrders(user, { customerId } = {}) {
  let filter;
  if (user.role === ROLES.CUSTOMER) filter = { customerId: user._id };
  else if (user.role === ROLES.ADMIN) filter = customerId ? { customerId } : {};
  else throw new ApiError(403, "You do not have permission to perform this action");

  const orders = await Order.find(filter).sort({ createdAt: -1, _id: -1 }).limit(MAX_ORDERS).lean();
  return orders.map(({ __v, ...o }) => o);
}

// First ORD-1234 in `text` that belongs to `customerId`, or null. Used to link inbound emails.
export async function findCustomerOrderInText(text, customerId) {
  const match = String(text ?? "").match(ORDER_NUMBER);
  if (!match) return null;
  return Order.findOne({ orderNumber: match[0].toUpperCase(), customerId });
}

// POST /inbound/order-events: the order system / courier reports a payment or delivery change.
// Updates the order, records the tracking event, then runs proactive outreach, which may open a
// ticket for the customer before they complain.
export async function applyOrderEvent({ orderNumber, paymentStatus, deliveryStatus, location, note }, now = new Date()) {
  const order = await Order.findOne({ orderNumber: orderNumber.toUpperCase() });
  if (!order) throw new ApiError(404, "Order not found");

  const previous = { paymentStatus: order.paymentStatus, deliveryStatus: order.deliveryStatus };
  if (paymentStatus) order.paymentStatus = paymentStatus;
  if (deliveryStatus) {
    order.deliveryStatus = deliveryStatus;
    order.trackingEvents.push({ status: deliveryStatus, location, note, at: now });
  }
  await order.save();

  const customer = await User.findById(order.customerId).select("name role isActive");
  const outreach = await evaluateOutreach(order, previous, { location, note }, customer);
  return { order: toOrderJSON(order), outreach };
}
