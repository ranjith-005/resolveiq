// Rules for the rule-based classifier and the priority service, kept as data so they can be tuned
// without touching code. Keywords are matched as whole words/phrases on normalized text
// (see text.js): lowercase, apostrophes dropped, punctuation -> spaces.
import { CATEGORIES, PRIORITIES } from "../utils/constants.js";

const { PAYMENT, TECHNICAL, ACCOUNT, DELIVERY, REFUND, GENERAL } = CATEGORIES;
const { CRITICAL, HIGH, MEDIUM, LOW } = PRIORITIES;

// ---------------------------------------------------------------------------------------------
// Classification
// A rule adds its weight to its category once, however many of its keywords appear.
// Weights: 3-4 strong signal, 2 medium, 1 weak/contextual.
// ---------------------------------------------------------------------------------------------
export const CATEGORY_RULES = Object.freeze([
  // PAYMENT
  { id: "payment.deducted", category: PAYMENT, weight: 3, keywords: ["deducted", "debited", "charged", "charge", "charges", "money taken", "amount taken"] },
  { id: "payment.payment", category: PAYMENT, weight: 2, keywords: ["payment", "payments", "paid", "pay", "transaction", "transactions"] },
  { id: "payment.methods", category: PAYMENT, weight: 2, keywords: ["card", "credit card", "debit card", "upi", "wallet", "net banking", "payment gateway"] },
  { id: "payment.billing", category: PAYMENT, weight: 2, keywords: ["billing", "bill", "invoice", "receipt"] },

  // TECHNICAL
  { id: "technical.outage", category: TECHNICAL, weight: 3, keywords: ["down", "outage", "not loading", "cannot load", "cant load", "unavailable", "server error"] },
  { id: "technical.crash", category: TECHNICAL, weight: 3, keywords: ["crash", "crashes", "crashed", "crashing", "freezes", "frozen", "hangs"] },
  { id: "technical.bug", category: TECHNICAL, weight: 3, keywords: ["bug", "glitch"] },
  { id: "technical.error", category: TECHNICAL, weight: 2, keywords: ["error", "errors", "not working", "broken", "fails to load", "blank screen"] },
  { id: "technical.surface", category: TECHNICAL, weight: 1, keywords: ["app", "website", "site", "page", "browser", "upload", "slow"] },

  // ACCOUNT
  { id: "account.login", category: ACCOUNT, weight: 3, keywords: ["log in", "login", "logged out", "sign in", "signin", "locked out"] },
  { id: "account.credentials", category: ACCOUNT, weight: 3, keywords: ["password", "otp", "verification code", "two factor", "2fa"] },
  { id: "account.account", category: ACCOUNT, weight: 2, keywords: ["account", "my account", "account locked", "hacked"] },
  { id: "account.profile", category: ACCOUNT, weight: 2, keywords: ["email address", "username", "profile", "phone number"] },

  // DELIVERY
  { id: "delivery.delivery", category: DELIVERY, weight: 3, keywords: ["delivery", "delivered", "deliver", "not delivered"] },
  { id: "delivery.shipping", category: DELIVERY, weight: 3, keywords: ["shipped", "shipping", "shipment", "courier", "dispatched", "dispatch"] },
  { id: "delivery.package", category: DELIVERY, weight: 2, keywords: ["parcel", "package", "consignment"] },
  { id: "delivery.tracking", category: DELIVERY, weight: 2, keywords: ["tracking", "tracking number", "track my order", "out for delivery"] },

  // REFUND
  { id: "refund.refund", category: REFUND, weight: 4, keywords: ["refund", "refunds", "refunded", "money back", "reimburse", "reimbursement"] },
  { id: "refund.return", category: REFUND, weight: 2, keywords: ["return", "returned", "returning"] },
  { id: "refund.cancel", category: REFUND, weight: 1, keywords: ["cancel", "cancelled", "canceled", "cancellation"] },

  // GENERAL
  { id: "general.hours", category: GENERAL, weight: 3, keywords: ["working hours", "opening hours", "business hours", "office hours", "open on"] },
  { id: "general.policy", category: GENERAL, weight: 3, keywords: ["warranty", "guarantee", "policy", "terms and conditions"] },
  { id: "general.question", category: GENERAL, weight: 1, keywords: ["what are", "how do i", "how can i", "question", "information", "do you", "contact"] },
]);

export const CLASSIFICATION = Object.freeze({
  // Below this confidence the classifier answers GENERAL and flags lowConfidence.
  threshold: 0.4,
  // A winning score at or above this counts as full-strength evidence (see classification.service).
  saturation: 4,
});

// ---------------------------------------------------------------------------------------------
// Priority
// A rule matches when EVERY group in `all` has at least one keyword in the text, and (if set)
// the ticket category is in `categories`. The highest matched priority wins.
// ---------------------------------------------------------------------------------------------
export const PRIORITY_RULES = Object.freeze([
  {
    id: "service.unavailable",
    priority: CRITICAL,
    reason: "Service appears to be completely unavailable",
    all: [[
      "completely down", "is down", "site down", "website down", "service down", "outage",
      "cannot load any page", "cant load any page", "not loading at all", "service unavailable",
      "completely unavailable", "nothing works", "down for everyone",
    ]],
  },
  {
    id: "payment.deducted_order_failed",
    priority: HIGH,
    reason: "Payment was taken but the order failed",
    all: [
      ["deducted", "debited", "charged", "money taken", "amount taken"],
      ["failed", "not confirmed", "unconfirmed", "not placed", "cancelled", "canceled"],
    ],
  },
  {
    id: "payment.duplicate_charge",
    priority: HIGH,
    reason: "Customer was charged more than once",
    all: [["charged twice", "charged multiple", "charged three times", "double charged", "duplicate payment", "duplicate charge"]],
  },
  {
    id: "account.access",
    priority: HIGH,
    reason: "Customer cannot access their account",
    all: [[
      "cannot log in", "cant log in", "unable to log in", "cannot login", "cant login", "unable to login",
      "cannot sign in", "cant sign in", "locked out", "account locked", "password", "hacked",
      "cannot access my account", "cant access my account",
    ]],
  },
  {
    id: "security.fraud",
    priority: HIGH,
    reason: "Possible fraud or unauthorized activity",
    all: [["fraud", "unauthorized", "unauthorised", "scam", "stolen"]],
  },
  {
    id: "technical.minor_issue",
    priority: MEDIUM,
    reason: "Feature-level technical issue",
    categories: [TECHNICAL],
    all: [["crash", "crashes", "crashed", "error", "bug", "glitch", "not working", "slow", "broken", "freezes"]],
  },
  {
    id: "general.information",
    priority: LOW,
    reason: "General information request",
    categories: [GENERAL],
    all: [["what are", "how do i", "how can i", "working hours", "opening hours", "information", "question", "do you"]],
  },
]);

// When no priority rule matches.
export const DEFAULT_PRIORITY = Object.freeze({
  [PAYMENT]: MEDIUM,
  [TECHNICAL]: MEDIUM,
  [ACCOUNT]: MEDIUM,
  [DELIVERY]: MEDIUM,
  [REFUND]: MEDIUM,
  [GENERAL]: LOW,
});

// Higher number = more urgent.
export const PRIORITY_RANK = Object.freeze({ [LOW]: 1, [MEDIUM]: 2, [HIGH]: 3, [CRITICAL]: 4 });

// ---------------------------------------------------------------------------------------------
// Proactive outreach
// When an order event moves an order INTO one of these states, the system opens a ticket for the
// customer before they have to complain (channel SYSTEM). Category and priority are fixed by the
// rule; the text is written to the customer, who sees the ticket in their portal.
// ---------------------------------------------------------------------------------------------
const formatDate = (d) =>
  d ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }) : null;
const formatAmount = (o) => {
  try {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency: o.currency || "INR" }).format(o.totalAmount);
  } catch {
    return `${o.currency} ${o.totalAmount}`;
  }
};

export const OUTREACH_RULES = Object.freeze([
  {
    id: "outreach.delivery_delayed",
    field: "deliveryStatus",
    value: "DELAYED",
    category: DELIVERY,
    priority: MEDIUM,
    title: (o) => `Your order ${o.orderNumber} is delayed`,
    description: (o, e) =>
      [
        `We noticed that your order ${o.orderNumber} is running late` +
          (o.expectedDeliveryAt ? ` (it was expected by ${formatDate(o.expectedDeliveryAt)}).` : "."),
        e.note ? `Latest courier update: ${e.note}${e.location ? ` (${e.location})` : ""}.` : null,
        "We have opened this ticket so our delivery team can follow up with the courier. We will post updates here; you don't need to do anything, but you can reply on this ticket if you have questions.",
      ]
        .filter(Boolean)
        .join("\n\n"),
  },
  {
    id: "outreach.delivery_failed",
    field: "deliveryStatus",
    value: "DELIVERY_FAILED",
    category: DELIVERY,
    priority: HIGH,
    title: (o) => `Delivery attempt failed for order ${o.orderNumber}`,
    description: (o, e) =>
      [
        `The courier could not deliver your order ${o.orderNumber}.`,
        e.note ? `Courier note: ${e.note}${e.location ? ` (${e.location})` : ""}.` : null,
        "We have opened this ticket so our delivery team can arrange another attempt. Please reply here if your address or phone number needs to be corrected.",
      ]
        .filter(Boolean)
        .join("\n\n"),
  },
  {
    id: "outreach.payment_failed",
    field: "paymentStatus",
    value: "FAILED",
    category: PAYMENT,
    priority: HIGH,
    title: (o) => `Payment issue on order ${o.orderNumber}`,
    description: (o) =>
      [
        `The payment of ${formatAmount(o)} for your order ${o.orderNumber} did not go through, so the order is not confirmed.`,
        "If the amount was debited from your account, failed payments are normally reversed to your account automatically by your bank or payment provider.",
        `We have opened this ticket so our payments team can check the transaction${o.paymentReference ? ` (reference ${o.paymentReference})` : ""} and keep you updated here.`,
      ].join("\n\n"),
  },
]);
