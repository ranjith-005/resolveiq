import { body, param, query } from "express-validator";
import { ROLES, CATEGORIES, AVAILABILITY, PRIORITIES, values } from "../utils/constants.js";
import { registerRules } from "./authValidators.js";

const enumMessage = (name, obj) => `${name} must be one of: ${values(obj).join(", ")}`;

export const userIdParam = [param("id").isMongoId().withMessage("id must be a valid id")];

const pageRules = [
  query("page")
    .optional()
    .isString().withMessage("page must be a single value").bail()
    .isInt({ min: 1, max: 1000 }).withMessage("page must be a whole number from 1 to 1000").bail()
    .toInt(),
  query("limit")
    .optional()
    .isString().withMessage("limit must be a single value").bail()
    .isInt({ min: 1, max: 100 }).withMessage("limit must be a whole number from 1 to 100").bail()
    .toInt(),
];

const booleanQuery = (name) =>
  query(name)
    .optional()
    .isString().withMessage(`${name} must be a single value`).bail()
    .isIn(["true", "false"]).withMessage(`${name} must be true or false`).bail()
    .toBoolean(true);

// supportedCategories: a non-empty list of distinct, valid categories.
const categoriesRule = (chain) =>
  chain
    .isArray({ min: 1, max: values(CATEGORIES).length })
    .withMessage("supportedCategories must be a non-empty list of categories").bail()
    .custom((list) => list.every((c) => typeof c === "string" && values(CATEGORIES).includes(c)))
    .withMessage(`supportedCategories: ${enumMessage("each category", CATEGORIES)}`).bail()
    .custom((list) => new Set(list).size === list.length)
    .withMessage("supportedCategories must not repeat a category");

// ---------- Users ----------

export const listUsersRules = [
  query("role")
    .optional()
    .isString().withMessage("role must be a single value").bail()
    .isIn(values(ROLES)).withMessage(enumMessage("role", ROLES)),
  query("q")
    .optional()
    .isString().withMessage("q must be a string").bail()
    .trim()
    .isLength({ min: 1, max: 100 }).withMessage("q must be 1 to 100 characters"),
  booleanQuery("isActive"),
  ...pageRules,
];

export const userStatusRules = [
  ...userIdParam,
  body("isActive")
    .exists().withMessage("isActive is required").bail()
    .isBoolean({ strict: true }).withMessage("isActive must be true or false"),
];

// ---------- Agents ----------

export const listAgentsRules = [
  query("category")
    .optional()
    .isString().withMessage("category must be a single value").bail()
    .isIn(values(CATEGORIES)).withMessage(enumMessage("category", CATEGORIES)),
  query("availability")
    .optional()
    .isString().withMessage("availability must be a single value").bail()
    .isIn(values(AVAILABILITY)).withMessage(enumMessage("availability", AVAILABILITY)),
  booleanQuery("isActive"),
];

// Same name/email/password rules as self-registration.
export const createAgentRules = [
  ...registerRules,
  categoriesRule(body("supportedCategories").exists().withMessage("supportedCategories is required").bail()),
  body("availabilityStatus")
    .optional()
    .isString().withMessage("availabilityStatus must be a string").bail()
    .isIn(values(AVAILABILITY)).withMessage(enumMessage("availabilityStatus", AVAILABILITY)),
];

export const updateAgentRules = [
  ...userIdParam,
  body("name")
    .optional()
    .isString().withMessage("Name must be a string").bail()
    .trim()
    .notEmpty().withMessage("Name is required").bail()
    .isLength({ max: 100 }).withMessage("Name cannot exceed 100 characters"),
  categoriesRule(body("supportedCategories").optional()),
];

export const availabilityRules = [
  ...userIdParam,
  body("availabilityStatus")
    .exists().withMessage("availabilityStatus is required").bail()
    .isString().withMessage("availabilityStatus must be a string").bail()
    .isIn(values(AVAILABILITY)).withMessage(enumMessage("availabilityStatus", AVAILABILITY)),
];

// ---------- SLA configuration ----------

export const MAX_FIRST_RESPONSE_MINUTES = 7 * 24 * 60; // 7 days
export const MAX_RESOLUTION_MINUTES = 90 * 24 * 60; // 90 days

export const updateSlaRules = [
  param("priority").isIn(values(PRIORITIES)).withMessage(enumMessage("priority", PRIORITIES)),
  body("firstResponseMinutes")
    .exists().withMessage("firstResponseMinutes is required").bail()
    .isInt({ min: 1, max: MAX_FIRST_RESPONSE_MINUTES })
    .withMessage(`firstResponseMinutes must be a whole number from 1 to ${MAX_FIRST_RESPONSE_MINUTES}`).bail()
    .toInt(),
  body("resolutionMinutes")
    .exists().withMessage("resolutionMinutes is required").bail()
    .isInt({ min: 1, max: MAX_RESOLUTION_MINUTES })
    .withMessage(`resolutionMinutes must be a whole number from 1 to ${MAX_RESOLUTION_MINUTES}`).bail()
    .toInt()
    .custom((value, { req }) => value >= Number(req.body.firstResponseMinutes))
    .withMessage("resolutionMinutes cannot be shorter than firstResponseMinutes"),
];

// ---------- Analytics ----------

const dateQuery = (name) =>
  query(name)
    .optional()
    .isString().withMessage(`${name} must be a single value`).bail()
    .isISO8601({ strict: true }).withMessage(`${name} must be an ISO date, e.g. 2026-12-01`);

export const analyticsRangeRules = [
  dateQuery("from"),
  dateQuery("to"),
  query("to")
    .optional()
    .custom((to, { req }) => !req.query.from || new Date(req.query.from) <= new Date(to))
    .withMessage("to must be on or after from"),
];
