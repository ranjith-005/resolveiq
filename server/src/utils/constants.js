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

// Turns one of the objects above into an array for a Mongoose `enum`.
export const values = (obj) => Object.values(obj);
