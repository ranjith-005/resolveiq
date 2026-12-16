import { body, param, query } from "express-validator";
import { STATUSES, CATEGORIES, PRIORITIES, CHANNELS, values } from "../utils/constants.js";

const OBJECT_ID = /^[0-9a-fA-F]{24}$/;
const TICKET_CODE = /^TKT-\d+$/i;

const enumMessage = (name, obj) => `${name} must be one of: ${values(obj).join(", ")}`;

// :id is a Mongo _id or a ticket code such as TKT-1024.
export const ticketIdParam = [
  param("id")
    .custom((value) => typeof value === "string" && (OBJECT_ID.test(value) || TICKET_CODE.test(value)))
    .withMessage("id must be a ticket id (TKT-1234) or a valid MongoDB id"),
];

const enumField = (chain, name, obj) =>
  chain.optional().isString().withMessage(`${name} must be a string`).bail().isIn(values(obj)).withMessage(enumMessage(name, obj));

const textField = (name, max, label) =>
  body(name)
    .isString().withMessage(`${label} must be a string`).bail()
    .trim()
    .isLength({ min: 1 }).withMessage(`${label} is required`).bail()
    .isLength({ max }).withMessage(`${label} cannot exceed ${max} characters`);

export const createTicketRules = [
  body("title").exists().withMessage("Title is required").bail(),
  textField("title", 150, "Title"),
  body("description").exists().withMessage("Description is required").bail(),
  textField("description", 5000, "Description"),
  enumField(body("category"), "category", CATEGORIES),
  enumField(body("priority"), "priority", PRIORITIES),
  body("customerId")
    .optional()
    .isString().withMessage("customerId must be a valid id").bail()
    .isMongoId().withMessage("customerId must be a valid id"),
  body("orderId")
    .optional({ values: "falsy" })
    .isString().withMessage("orderId must be a valid id").bail()
    .isMongoId().withMessage("orderId must be a valid id"),
];

export const classifyPreviewRules = [
  body("title").exists().withMessage("Title is required").bail(),
  textField("title", 150, "Title"),
  body("description").exists().withMessage("Description is required").bail(),
  textField("description", 5000, "Description"),
];

export const assignRules = [
  ...ticketIdParam,
  body("agentId")
    .optional()
    .isString().withMessage("agentId must be a valid id").bail()
    .isMongoId().withMessage("agentId must be a valid id"),
];

// Which fields a role may send is decided in the service; here we only check types and values.
export const updateTicketRules = [
  ...ticketIdParam,
  textField("title", 150, "Title").optional(),
  textField("description", 5000, "Description").optional(),
  enumField(body("status"), "status", STATUSES),
  enumField(body("priority"), "priority", PRIORITIES),
  enumField(body("category"), "category", CATEGORIES),
];

export const SORT_OPTIONS = ["createdAt", "-createdAt", "firstResponseDeadline"];

export const listTicketsRules = [
  enumField(query("status"), "status", STATUSES),
  enumField(query("category"), "category", CATEGORIES),
  enumField(query("priority"), "priority", PRIORITIES),
  enumField(query("channel"), "channel", CHANNELS),
  query("q")
    .optional()
    .isString().withMessage("q must be a string").bail()
    .trim()
    .isLength({ min: 1, max: 200 }).withMessage("q must be 1 to 200 characters"),
  // Staff work queues. Overdue uses the same rule as getSlaState / analytics.
  query("overdue")
    .optional()
    .isString().withMessage("overdue must be a single value").bail()
    .isIn(["true"]).withMessage("overdue can only be true").bail()
    .toBoolean(true),
  query("needsAttention")
    .optional()
    .isString().withMessage("needsAttention must be a single value").bail()
    .isIn(["true"]).withMessage("needsAttention can only be true").bail()
    .toBoolean(true),
  query("sort")
    .optional()
    .isString().withMessage("sort must be a string").bail()
    .isIn(SORT_OPTIONS).withMessage(`sort must be one of: ${SORT_OPTIONS.join(", ")}`),
  query("page")
    .optional()
    .isString().withMessage("page must be a single value").bail()
    // Capped so a single request can't force a huge skip; use filters/search to narrow results.
    .isInt({ min: 1, max: 1000 }).withMessage("page must be a whole number from 1 to 1000").bail()
    .toInt(),
  query("limit")
    .optional()
    .isString().withMessage("limit must be a single value").bail()
    .isInt({ min: 1, max: 50 }).withMessage("limit must be a whole number from 1 to 50").bail()
    .toInt(),
];
