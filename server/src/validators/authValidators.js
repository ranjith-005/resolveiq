import { body } from "express-validator";

// Emails are only trimmed and lowercased (matching the User model). normalizeEmail() is not
// used because it rewrites addresses, e.g. strips dots from Gmail local parts.
const emailRule = () =>
  body("email")
    .exists({ values: "falsy" }).withMessage("Email is required").bail()
    .isString().withMessage("Email must be a string").bail()
    .trim()
    .isEmail().withMessage("Email is not valid").bail()
    .toLowerCase();

export const registerRules = [
  body("name")
    .exists({ values: "falsy" }).withMessage("Name is required").bail()
    .isString().withMessage("Name must be a string").bail()
    .trim()
    .notEmpty().withMessage("Name is required").bail()
    .isLength({ max: 100 }).withMessage("Name cannot exceed 100 characters"),
  emailRule(),
  body("password")
    .exists({ values: "falsy" }).withMessage("Password is required").bail()
    .isString().withMessage("Password must be a string").bail()
    .isLength({ min: 8 }).withMessage("Password must be at least 8 characters").bail()
    // bcrypt only uses the first 72 bytes; longer passwords would be silently truncated.
    .custom((value) => Buffer.byteLength(value, "utf8") <= 72)
    .withMessage("Password cannot exceed 72 bytes").bail()
    .matches(/[A-Za-z]/).withMessage("Password must contain at least one letter").bail()
    .matches(/\d/).withMessage("Password must contain at least one number"),
];

// No complexity check on login: it only has to match the stored hash.
export const loginRules = [
  emailRule(),
  body("password")
    .exists({ values: "falsy" }).withMessage("Password is required").bail()
    .isString().withMessage("Password must be a string"),
];

// PATCH /auth/me: name and/or a password change. Other keys are rejected in the service.
export const updateMeRules = [
  body("name")
    .optional()
    .isString().withMessage("Name must be a string").bail()
    .trim()
    .notEmpty().withMessage("Name is required").bail()
    .isLength({ max: 100 }).withMessage("Name cannot exceed 100 characters"),
  body("currentPassword")
    .optional()
    .isString().withMessage("currentPassword must be a string"),
  body("newPassword")
    .optional()
    .isString().withMessage("newPassword must be a string").bail()
    .isLength({ min: 8 }).withMessage("Password must be at least 8 characters").bail()
    .custom((value) => Buffer.byteLength(value, "utf8") <= 72)
    .withMessage("Password cannot exceed 72 bytes").bail()
    .matches(/[A-Za-z]/).withMessage("Password must contain at least one letter").bail()
    .matches(/\d/).withMessage("Password must contain at least one number"),
];
