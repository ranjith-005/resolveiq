// Shared enum values. Import these everywhere instead of repeating string literals.

export const ROLES = Object.freeze({
  CUSTOMER: "CUSTOMER",
  AGENT: "AGENT",
  ADMIN: "ADMIN",
});

export const CATEGORIES = Object.freeze({
  PAYMENT: "PAYMENT",
  TECHNICAL: "TECHNICAL",
  ACCOUNT: "ACCOUNT",
  DELIVERY: "DELIVERY",
  REFUND: "REFUND",
  GENERAL: "GENERAL",
});

export const PRIORITIES = Object.freeze({
  CRITICAL: "CRITICAL",
  HIGH: "HIGH",
  MEDIUM: "MEDIUM",
  LOW: "LOW",
});

export const STATUSES = Object.freeze({
  OPEN: "OPEN",
  ASSIGNED: "ASSIGNED",
  IN_PROGRESS: "IN_PROGRESS",
  WAITING_FOR_CUSTOMER: "WAITING_FOR_CUSTOMER",
  RESOLVED: "RESOLVED",
  CLOSED: "CLOSED",
});

export const AVAILABILITY = Object.freeze({
  AVAILABLE: "AVAILABLE",
  BUSY: "BUSY",
  OFFLINE: "OFFLINE",
});

export const VISIBILITY = Object.freeze({
  PUBLIC: "PUBLIC",
  INTERNAL: "INTERNAL",
});

export const ACTIVITY_ACTIONS = Object.freeze({
  TICKET_CREATED: "TICKET_CREATED",
  STATUS_CHANGED: "STATUS_CHANGED",
  PRIORITY_CHANGED: "PRIORITY_CHANGED",
  CATEGORY_CHANGED: "CATEGORY_CHANGED",
  TICKET_ASSIGNED: "TICKET_ASSIGNED",
  TICKET_REASSIGNED: "TICKET_REASSIGNED",
  NEEDS_ATTENTION_FLAGGED: "NEEDS_ATTENTION_FLAGGED",
  COMMENT_ADDED: "COMMENT_ADDED",
  TICKET_REOPENED: "TICKET_REOPENED",
});

// Where a ticket came from: the web form, an inbound email, or opened by the system itself
// (proactive outreach on an order problem).
export const CHANNELS = Object.freeze({
  WEB: "WEB",
  EMAIL: "EMAIL",
  SYSTEM: "SYSTEM",
});

export const PAYMENT_METHODS = Object.freeze({
  UPI: "UPI",
  CARD: "CARD",
  NET_BANKING: "NET_BANKING",
  WALLET: "WALLET",
  COD: "COD",
});

export const PAYMENT_STATUSES = Object.freeze({
  PENDING: "PENDING",
  PAID: "PAID",
  FAILED: "FAILED",
  REFUNDED: "REFUNDED",
});

export const DELIVERY_STATUSES = Object.freeze({
  PROCESSING: "PROCESSING",
  SHIPPED: "SHIPPED",
  OUT_FOR_DELIVERY: "OUT_FOR_DELIVERY",
  DELIVERED: "DELIVERED",
  DELAYED: "DELAYED",
  DELIVERY_FAILED: "DELIVERY_FAILED",
  CANCELLED: "CANCELLED",
});

// Turns one of the objects above into an array for a Mongoose `enum`.
export const values = (obj) => Object.values(obj);
