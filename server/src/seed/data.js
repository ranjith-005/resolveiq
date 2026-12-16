// Demo data for `npm run seed`. Development only; these passwords are public on purpose.
import {
  ROLES,
  CATEGORIES,
  PRIORITIES,
  STATUSES,
  AVAILABILITY,
  VISIBILITY,
  ACTIVITY_ACTIONS,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  DELIVERY_STATUSES,
} from "../utils/constants.js";

const { CUSTOMER, AGENT, ADMIN } = ROLES;
const { PAYMENT, TECHNICAL, ACCOUNT, DELIVERY, REFUND, GENERAL } = CATEGORIES;
const { CRITICAL, HIGH, MEDIUM, LOW } = PRIORITIES;
const { OPEN, ASSIGNED, IN_PROGRESS, WAITING_FOR_CUSTOMER, RESOLVED, CLOSED } = STATUSES;
const A = ACTIVITY_ACTIONS;

export const DEMO_PASSWORDS = Object.freeze({
  [ADMIN]: "Admin@123",
  [AGENT]: "Agent@123",
  [CUSTOMER]: "Customer@123",
});

// `key` is how tickets, comments and events below refer to each user.
export const users = [
  { key: "admin", name: "Asha Admin", email: "admin@resolveiq.test", role: ADMIN },
  {
    key: "agentPay",
    name: "Priya Payments",
    email: "agent.payments@resolveiq.test",
    role: AGENT,
    supportedCategories: [PAYMENT, REFUND],
    availabilityStatus: AVAILABILITY.AVAILABLE,
  },
  {
    key: "agentTech",
    name: "Tom Technical",
    email: "agent.tech@resolveiq.test",
    role: AGENT,
    supportedCategories: [TECHNICAL, ACCOUNT],
    availabilityStatus: AVAILABILITY.AVAILABLE,
  },
  {
    key: "agentGeneral",
    name: "Gita General",
    email: "agent.general@resolveiq.test",
    role: AGENT,
    supportedCategories: [GENERAL, ACCOUNT, PAYMENT],
    availabilityStatus: AVAILABILITY.BUSY,
  },
  {
    key: "agentDelivery",
    name: "Dev Delivery",
    email: "agent.delivery@resolveiq.test",
    role: AGENT,
    supportedCategories: [DELIVERY, REFUND],
    availabilityStatus: AVAILABILITY.OFFLINE,
  },
  { key: "customer1", name: "Carlos Customer", email: "customer1@resolveiq.test", role: CUSTOMER },
  { key: "customer2", name: "Chen Customer", email: "customer2@resolveiq.test", role: CUSTOMER },
];

// SLA targets in minutes. First-response values come from SPEC 4.6.
// Resolution targets are demonstration values chosen for this project:
//   CRITICAL 4 hours, HIGH 1 day, MEDIUM 3 days, LOW 7 days.
export const slaConfigurations = [
  { priority: CRITICAL, firstResponseMinutes: 15, resolutionMinutes: 240 },
  { priority: HIGH, firstResponseMinutes: 60, resolutionMinutes: 1440 },
  { priority: MEDIUM, firstResponseMinutes: 240, resolutionMinutes: 4320 },
  { priority: LOW, firstResponseMinutes: 1440, resolutionMinutes: 10080 },
];

// Demo orders (what the store's order system would hold). Times are in DAYS before the seed
// runs. Tickets below link to an order with `order: "ORD-xxxx"`.
// ORD-5003, ORD-5005 and ORD-5006 have no ticket on purpose: they are the ones to push order
// events at to see proactive outreach (see README, "Proactive outreach").
const D = DELIVERY_STATUSES;
export const orders = [
  {
    orderNumber: "ORD-5001",
    customer: "customer1",
    createdDaysAgo: 0.2,
    items: [{ name: "Wireless headphones", quantity: 1, price: 2499 }],
    paymentMethod: PAYMENT_METHODS.CARD,
    paymentStatus: PAYMENT_STATUSES.FAILED,
    paymentReference: "CARD-TXN-88213407",
    deliveryStatus: D.PROCESSING,
    events: [],
  },
  {
    orderNumber: "ORD-5002",
    customer: "customer1",
    createdDaysAgo: 20,
    items: [{ name: "Winter jacket", quantity: 1, price: 3999 }],
    paymentMethod: PAYMENT_METHODS.UPI,
    paymentStatus: PAYMENT_STATUSES.PAID,
    paymentReference: "UPI-430918276615",
    deliveryStatus: D.DELIVERED,
    courier: "BlueDart",
    trackingNumber: "BD7781230045",
    expectedDeliveryDaysAgo: 16,
    events: [
      { status: D.SHIPPED, daysAgo: 18, location: "Bengaluru hub" },
      { status: D.OUT_FOR_DELIVERY, daysAgo: 16, location: "Kochi" },
      { status: D.DELIVERED, daysAgo: 16, location: "Kochi" },
    ],
  },
  {
    orderNumber: "ORD-5003",
    customer: "customer1",
    createdDaysAgo: 4,
    items: [
      { name: "Running shoes", quantity: 1, price: 2899 },
      { name: "Sports socks (3 pairs)", quantity: 1, price: 399 },
    ],
    paymentMethod: PAYMENT_METHODS.UPI,
    paymentStatus: PAYMENT_STATUSES.PAID,
    paymentReference: "UPI-430977120934",
    deliveryStatus: D.SHIPPED,
    courier: "Delhivery",
    trackingNumber: "DLV55120987",
    expectedDeliveryDaysAgo: 0,
    events: [{ status: D.SHIPPED, daysAgo: 3, location: "Mumbai hub" }],
  },
  {
    orderNumber: "ORD-5004",
    customer: "customer2",
    createdDaysAgo: 11,
    items: [{ name: "Smart watch", quantity: 1, price: 5499 }],
    paymentMethod: PAYMENT_METHODS.NET_BANKING,
    paymentStatus: PAYMENT_STATUSES.PAID,
    paymentReference: "NB-2026120411893",
    deliveryStatus: D.DELAYED,
    courier: "Ekart",
    trackingNumber: "EK90012384",
    expectedDeliveryDaysAgo: 6,
    events: [
      { status: D.SHIPPED, daysAgo: 10, location: "Delhi hub" },
      { status: D.DELAYED, daysAgo: 5, location: "Hyderabad hub", note: "Held at sorting centre" },
    ],
  },
  {
    orderNumber: "ORD-5005",
    customer: "customer2",
    createdDaysAgo: 3,
    items: [{ name: "Bluetooth speaker", quantity: 1, price: 1799 }],
    paymentMethod: PAYMENT_METHODS.COD,
    paymentStatus: PAYMENT_STATUSES.PENDING,
    deliveryStatus: D.OUT_FOR_DELIVERY,
    courier: "Delhivery",
    trackingNumber: "DLV55124410",
    expectedDeliveryDaysAgo: 0,
    events: [
      { status: D.SHIPPED, daysAgo: 2, location: "Chennai hub" },
      { status: D.OUT_FOR_DELIVERY, daysAgo: 0.1, location: "Chennai" },
    ],
  },
  {
    orderNumber: "ORD-5006",
    customer: "customer1",
    createdDaysAgo: 0.05,
    items: [{ name: "Laptop backpack", quantity: 1, price: 1299 }],
    paymentMethod: PAYMENT_METHODS.UPI,
    paymentStatus: PAYMENT_STATUSES.PENDING,
    paymentReference: "UPI-431002558170",
    deliveryStatus: D.PROCESSING,
    events: [],
  },
];

// Times are in minutes: `createdMinutesAgo` is relative to when the seed runs,
// every other time (`at`, `firstResponseAfter`, `resolvedAfter`) is minutes after creation.
// `events` become ActivityLog entries; `by: null` means the system did it.
// Deadlines are calculated by seed.js from `priority` and the SLA table above.
export const tickets = [
  {
    // TKT-1001
    title: "Payment deducted but order not confirmed",
    description:
      "My payment of 2,499 was deducted from my card, but my order was not confirmed and shows as failed.",
    category: PAYMENT,
    suggestedCategory: PAYMENT,
    priority: HIGH,
    suggestedPriority: HIGH,
    status: IN_PROGRESS,
    customer: "customer1",
    order: "ORD-5001",
    agent: "agentPay",
    createdMinutesAgo: 180,
    firstResponseAfter: 30,
    events: [
      { at: 1, action: A.TICKET_ASSIGNED, by: null },
      { at: 1, action: A.STATUS_CHANGED, by: null, from: OPEN, to: ASSIGNED },
      { at: 30, action: A.STATUS_CHANGED, by: "agentPay", from: ASSIGNED, to: IN_PROGRESS },
    ],
  },
  {
    // TKT-1002: critical, assigned, first response not yet due
    title: "Website completely down - cannot load any page",
    description: "The whole site returns an error for every page. The service is completely unavailable.",
    category: TECHNICAL,
    suggestedCategory: TECHNICAL,
    priority: CRITICAL,
    suggestedPriority: CRITICAL,
    status: ASSIGNED,
    customer: "customer2",
    agent: "agentTech",
    createdMinutesAgo: 10,
    events: [
      { at: 1, action: A.TICKET_ASSIGNED, by: null },
      { at: 1, action: A.STATUS_CHANGED, by: null, from: OPEN, to: ASSIGNED },
    ],
  },
  {
    // TKT-1003: overdue, past its 60-minute first-response deadline with no response
    title: "Cannot log in after password reset",
    description: "I reset my password but the login page keeps saying my credentials are invalid.",
    category: ACCOUNT,
    suggestedCategory: ACCOUNT,
    priority: HIGH,
    suggestedPriority: HIGH,
    status: OPEN,
    customer: "customer1",
    agent: null,
    createdMinutesAgo: 300,
    events: [],
  },
  {
    // TKT-1004: no eligible agent (the only DELIVERY agent is OFFLINE), flagged for an admin
    title: "Order not delivered after 10 days",
    description: "My order was marked as shipped 10 days ago but I still have not received it.",
    category: DELIVERY,
    suggestedCategory: DELIVERY,
    priority: MEDIUM,
    suggestedPriority: MEDIUM,
    status: OPEN,
    customer: "customer2",
    order: "ORD-5004",
    agent: null,
    needsAttention: true,
    createdMinutesAgo: 60,
    createdDescription: "Ticket created",
    events: [{ at: 0, action: A.NEEDS_ATTENTION_FLAGGED, by: null, reason: "No available agent supports DELIVERY" }],
  },
  {
    // TKT-1005: admin lowered the suggested priority
    title: "Refund not received for returned item",
    description: "I returned a jacket two weeks ago and the refund has not arrived in my account.",
    category: REFUND,
    suggestedCategory: REFUND,
    priority: MEDIUM,
    suggestedPriority: HIGH,
    status: WAITING_FOR_CUSTOMER,
    customer: "customer1",
    order: "ORD-5002",
    agent: "agentPay",
    createdMinutesAgo: 2880,
    firstResponseAfter: 120,
    events: [
      { at: 5, action: A.PRIORITY_CHANGED, by: "admin", from: HIGH, to: MEDIUM },
      { at: 6, action: A.TICKET_ASSIGNED, by: "admin" },
      { at: 6, action: A.STATUS_CHANGED, by: "admin", from: OPEN, to: ASSIGNED },
      { at: 120, action: A.STATUS_CHANGED, by: "agentPay", from: ASSIGNED, to: IN_PROGRESS },
      { at: 121, action: A.STATUS_CHANGED, by: "agentPay", from: IN_PROGRESS, to: WAITING_FOR_CUSTOMER },
    ],
  },
  {
    // TKT-1006
    title: "How do I change my delivery address?",
    description: "I moved recently and would like to know how to update my saved delivery address.",
    category: GENERAL,
    suggestedCategory: GENERAL,
    priority: LOW,
    suggestedPriority: LOW,
    status: RESOLVED,
    customer: "customer2",
    agent: "agentGeneral",
    createdMinutesAgo: 4320,
    firstResponseAfter: 600,
    resolvedAfter: 1440,
    events: [
      { at: 1, action: A.TICKET_ASSIGNED, by: null },
      { at: 1, action: A.STATUS_CHANGED, by: null, from: OPEN, to: ASSIGNED },
      { at: 600, action: A.STATUS_CHANGED, by: "agentGeneral", from: ASSIGNED, to: IN_PROGRESS },
      { at: 1440, action: A.STATUS_CHANGED, by: "agentGeneral", from: IN_PROGRESS, to: RESOLVED },
    ],
  },
  {
    // TKT-1007: agent raised the suggested priority
    title: "App crashes when uploading profile photo",
    description: "The mobile app closes every time I try to upload a new profile photo.",
    category: TECHNICAL,
    suggestedCategory: TECHNICAL,
    priority: MEDIUM,
    suggestedPriority: LOW,
    status: IN_PROGRESS,
    customer: "customer1",
    agent: "agentTech",
    createdMinutesAgo: 1440,
    firstResponseAfter: 200,
    events: [
      { at: 1, action: A.TICKET_ASSIGNED, by: null },
      { at: 1, action: A.STATUS_CHANGED, by: null, from: OPEN, to: ASSIGNED },
      { at: 190, action: A.PRIORITY_CHANGED, by: "agentTech", from: LOW, to: MEDIUM },
      { at: 200, action: A.STATUS_CHANGED, by: "agentTech", from: ASSIGNED, to: IN_PROGRESS },
    ],
  },
  {
    // TKT-1008: admin raised the suggested priority
    title: "Charged multiple times for one order",
    description: "I was charged three times for the same order. Please reverse the duplicate payments.",
    category: PAYMENT,
    suggestedCategory: PAYMENT,
    priority: CRITICAL,
    suggestedPriority: HIGH,
    status: RESOLVED,
    customer: "customer2",
    agent: "agentPay",
    createdMinutesAgo: 7200,
    firstResponseAfter: 10,
    resolvedAfter: 180,
    events: [
      { at: 2, action: A.PRIORITY_CHANGED, by: "admin", from: HIGH, to: CRITICAL },
      { at: 3, action: A.TICKET_ASSIGNED, by: "admin" },
      { at: 3, action: A.STATUS_CHANGED, by: "admin", from: OPEN, to: ASSIGNED },
      { at: 10, action: A.STATUS_CHANGED, by: "agentPay", from: ASSIGNED, to: IN_PROGRESS },
      { at: 180, action: A.STATUS_CHANGED, by: "agentPay", from: IN_PROGRESS, to: RESOLVED },
    ],
  },
  {
    // TKT-1009
    title: "Update email address on my account",
    description: "Please help me change the email address on my account to my new work email.",
    category: ACCOUNT,
    suggestedCategory: ACCOUNT,
    priority: LOW,
    suggestedPriority: LOW,
    status: CLOSED,
    customer: "customer1",
    agent: "agentGeneral",
    createdMinutesAgo: 14400,
    firstResponseAfter: 300,
    resolvedAfter: 2000,
    events: [
      { at: 1, action: A.TICKET_ASSIGNED, by: null },
      { at: 1, action: A.STATUS_CHANGED, by: null, from: OPEN, to: ASSIGNED },
      { at: 300, action: A.STATUS_CHANGED, by: "agentGeneral", from: ASSIGNED, to: IN_PROGRESS },
      { at: 2000, action: A.STATUS_CHANGED, by: "agentGeneral", from: IN_PROGRESS, to: RESOLVED },
      { at: 3500, action: A.STATUS_CHANGED, by: "agentGeneral", from: RESOLVED, to: CLOSED },
    ],
  },
  {
    // TKT-1010: resolved, then reopened by the customer
    title: "Question about warranty coverage",
    description: "Does the standard warranty cover accidental damage to the screen?",
    category: GENERAL,
    suggestedCategory: GENERAL,
    priority: MEDIUM,
    suggestedPriority: LOW,
    status: IN_PROGRESS,
    customer: "customer2",
    agent: "agentGeneral",
    createdMinutesAgo: 5760,
    firstResponseAfter: 60,
    events: [
      { at: 1, action: A.TICKET_ASSIGNED, by: null },
      { at: 1, action: A.STATUS_CHANGED, by: null, from: OPEN, to: ASSIGNED },
      { at: 2, action: A.PRIORITY_CHANGED, by: "admin", from: LOW, to: MEDIUM },
      { at: 60, action: A.STATUS_CHANGED, by: "agentGeneral", from: ASSIGNED, to: IN_PROGRESS },
      { at: 1440, action: A.STATUS_CHANGED, by: "agentGeneral", from: IN_PROGRESS, to: RESOLVED },
      { at: 2000, action: A.TICKET_REOPENED, by: "customer2", from: RESOLVED, to: IN_PROGRESS },
    ],
  },
];

// `ticket` is the index into `tickets` above. Each comment also gets a COMMENT_ADDED log.
export const comments = [
  {
    ticket: 0,
    author: "agentPay",
    at: 30,
    visibility: VISIBILITY.PUBLIC,
    message: "Thanks for reporting this. I'm checking the payment with our gateway now.",
  },
  {
    ticket: 0,
    author: "agentPay",
    at: 35,
    visibility: VISIBILITY.INTERNAL,
    message: "Gateway shows the capture succeeded but the order-confirmation webhook failed. Raising with engineering.",
  },
  {
    ticket: 0,
    author: "customer1",
    at: 45,
    visibility: VISIBILITY.PUBLIC,
    message: "Thank you. The amount was 2,499 and it was paid by card.",
  },
  {
    ticket: 4,
    author: "agentPay",
    at: 121,
    visibility: VISIBILITY.PUBLIC,
    message: "Could you share the return tracking number so I can trace the refund?",
  },
  {
    ticket: 5,
    author: "agentGeneral",
    at: 600,
    visibility: VISIBILITY.PUBLIC,
    message: "You can change it under Profile > Addresses. Let me know if that works.",
  },
  {
    ticket: 5,
    author: "customer2",
    at: 700,
    visibility: VISIBILITY.PUBLIC,
    message: "That worked, thanks!",
  },
  {
    ticket: 6,
    author: "agentTech",
    at: 200,
    visibility: VISIBILITY.INTERNAL,
    message: "Reproduced on Android 14 with images over 5 MB. Likely a memory issue in the resize step.",
  },
  {
    ticket: 9,
    author: "customer2",
    at: 1990,
    visibility: VISIBILITY.PUBLIC,
    message: "The answer didn't say whether accidental damage is covered. Reopening.",
  },
];
